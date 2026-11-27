use anyhow::anyhow;
use tokio::process::Command as TokioCommand;
use tokio::time::{timeout, Duration};

use crate::models::{ActiveWifiInterface, WifiNetwork, WifiNetworkBssid};

use super::vendor::lookup_vendor;

pub async fn get_wifi_networks_payload() -> anyhow::Result<Vec<WifiNetwork>> {
    if !cfg!(target_os = "windows") {
        anyhow::bail!("Wi-Fi scanning is currently only supported on Windows. Support for Linux and macOS is planned for a future release.");
    }

    let mut command = TokioCommand::new("netsh");
    command.args(["wlan", "show", "networks", "mode=bssid"]);
    #[cfg(target_os = "windows")]
    {
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    command.kill_on_drop(true);

    let output = timeout(Duration::from_secs(5), command.output())
        .await
        .map_err(|_| anyhow!("Wi-Fi sweep timed out"))??;

    if !output.status.success() {
        anyhow::bail!("Wi-Fi sweep failed: ensure Wi-Fi adapter is enabled.");
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let networks = parse_netsh_wlan_networks(&stdout);
    Ok(networks)
}

pub async fn get_active_wifi_interface_payload() -> anyhow::Result<Option<ActiveWifiInterface>> {
    if !cfg!(target_os = "windows") {
        anyhow::bail!("Wi-Fi diagnostics are currently only supported on Windows. Support for Linux and macOS is planned for a future release.");
    }

    let mut command = TokioCommand::new("netsh");
    command.args(["wlan", "show", "interfaces"]);
    #[cfg(target_os = "windows")]
    {
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    command.kill_on_drop(true);

    let output = timeout(Duration::from_secs(5), command.output())
        .await
        .map_err(|_| anyhow!("Wi-Fi interface details lookup timed out"))??;

    if !output.status.success() {
        return Ok(None);
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let interface = parse_netsh_wlan_interface(&stdout);
    Ok(interface)
}

fn parse_netsh_wlan_networks(output: &str) -> Vec<WifiNetwork> {
    let mut networks = Vec::new();
    let mut current_network: Option<WifiNetwork> = None;
    let mut current_bssid: Option<WifiNetworkBssid> = None;

    for line in output.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }

        if line.starts_with("SSID ") {
            if let Some(mut net) = current_network.take() {
                if let Some(bssid) = current_bssid.take() {
                    net.bssids.push(bssid);
                }
                finalize_network(&mut net);
                networks.push(net);
            }

            let parts: Vec<&str> = line.splitn(2, ':').collect();
            if parts.len() == 2 {
                let ssid = parts[1].trim().to_string();
                current_network = Some(WifiNetwork {
                    ssid: if ssid.is_empty() {
                        "<Hidden SSID>".to_string()
                    } else {
                        ssid
                    },
                    authentication: "Unknown".to_string(),
                    encryption: "Unknown".to_string(),
                    signal: 0,
                    band: "Unknown".to_string(),
                    bssids: Vec::new(),
                });
            }
        } else if let Some(ref mut net) = current_network {
            let parts: Vec<&str> = line.splitn(2, ':').collect();
            if parts.len() == 2 {
                let key = parts[0].trim().to_ascii_lowercase();
                let val = parts[1].trim().to_string();

                if key.starts_with("bssid ") {
                    if let Some(bssid) = current_bssid.take() {
                        net.bssids.push(bssid);
                    }
                    current_bssid = Some(WifiNetworkBssid {
                        bssid: val.to_ascii_uppercase(),
                        signal: 0,
                        channel: 0,
                        frequency: "Unknown".to_string(),
                        vendor: lookup_vendor(&val),
                    });
                } else if let Some(ref mut bssid) = current_bssid {
                    if key == "signal" {
                        let sig_str = val.trim_end_matches('%').trim();
                        bssid.signal = sig_str.parse().unwrap_or(0);
                    } else if key == "channel" {
                        bssid.channel = val.parse().unwrap_or(0);
                        bssid.frequency = classify_wifi_band(bssid.channel);
                    }
                } else {
                    if key.contains("authentication") {
                        net.authentication = val;
                    } else if key.contains("encryption") {
                        net.encryption = val;
                    }
                }
            }
        }
    }

    if let Some(mut net) = current_network.take() {
        if let Some(bssid) = current_bssid.take() {
            net.bssids.push(bssid);
        }
        finalize_network(&mut net);
        networks.push(net);
    }

    networks
}

fn classify_wifi_band(channel: u32) -> String {
    if channel == 0 {
        "Unknown".to_string()
    } else if channel >= 36 {
        "5 GHz".to_string()
    } else {
        "2.4 GHz".to_string()
    }
}

fn finalize_network(net: &mut WifiNetwork) {
    if net.bssids.is_empty() {
        return;
    }

    // De-duplicate BSSIDs by MAC address, keeping the one with higher signal strength
    // This cleans up historic cached records in Windows WLAN service during channel changes
    let mut unique_bssids: Vec<WifiNetworkBssid> = Vec::new();
    for b in net.bssids.drain(..) {
        if let Some(existing) = unique_bssids.iter_mut().find(|x| x.bssid == b.bssid) {
            if b.signal > existing.signal {
                *existing = b;
            }
        } else {
            unique_bssids.push(b);
        }
    }
    net.bssids = unique_bssids;

    net.signal = net.bssids.iter().map(|b| b.signal).max().unwrap_or(0);

    let has_2g = net.bssids.iter().any(|b| (1..36).contains(&b.channel));
    let has_5g = net.bssids.iter().any(|b| b.channel >= 36);

    net.band = match (has_2g, has_5g) {
        (true, true) => "Mixed".to_string(),
        (true, false) => "2.4 GHz".to_string(),
        (false, true) => "5 GHz".to_string(),
        _ => "Unknown".to_string(),
    };
}

fn parse_netsh_wlan_interface(output: &str) -> Option<ActiveWifiInterface> {
    let mut interfaces = Vec::new();
    let mut current_interface: Option<ActiveWifiInterface> = None;

    for line in output.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }

        let parts: Vec<&str> = line.splitn(2, ':').collect();
        if parts.len() == 2 {
            let key = parts[0].trim().to_ascii_lowercase();
            let val = parts[1].trim().to_string();

            if key == "name" {
                if let Some(iface) = current_interface.take() {
                    interfaces.push(iface);
                }
                current_interface = Some(ActiveWifiInterface {
                    name: val,
                    description: String::new(),
                    mac: String::new(),
                    state: String::new(),
                    ssid: String::new(),
                    bssid: String::new(),
                    signal: 0,
                    channel: 0,
                    receive_rate: 0,
                    transmit_rate: 0,
                    vendor: String::new(),
                });
            } else if let Some(ref mut iface) = current_interface {
                if key == "description" {
                    iface.description = val;
                } else if key == "physical address" {
                    iface.mac = val.to_ascii_uppercase();
                } else if key == "state" {
                    iface.state = val;
                } else if key == "ssid" {
                    iface.ssid = val;
                } else if key == "bssid" || key == "ap bssid" {
                    iface.bssid = val.to_ascii_uppercase();
                } else if key == "signal" {
                    let sig_str = val.trim_end_matches('%').trim();
                    iface.signal = sig_str.parse().unwrap_or(0);
                } else if key == "channel" {
                    iface.channel = val.parse().unwrap_or(0);
                } else if key == "receive rate (mbps)" {
                    iface.receive_rate = val.parse::<f32>().map(|f| f.round() as u32).unwrap_or(0);
                } else if key == "transmit rate (mbps)" {
                    iface.transmit_rate = val.parse::<f32>().map(|f| f.round() as u32).unwrap_or(0);
                }
            }
        }
    }

    if let Some(iface) = current_interface.take() {
        interfaces.push(iface);
    }

    // Resolve OUI vendors for BSSIDs of discovered active interfaces
    for iface in &mut interfaces {
        if !iface.bssid.is_empty() {
            iface.vendor = lookup_vendor(&iface.bssid);
        }
    }

    // Always locate and return the active interface that is physically "connected"
    interfaces
        .into_iter()
        .find(|iface| iface.state.eq_ignore_ascii_case("connected"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_netsh_wlan_networks_parses_ssids_hidden_and_dedups_bssids() {
        let sample = "\
Interface name : Wi-Fi
There are 2 networks currently visible.

SSID 1 : HomeFiber
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : aa:bb:cc:dd:ee:01
         Signal             : 62%
         Radio type         : 802.11n
         Channel            : 6
    BSSID 2                 : aa:bb:cc:dd:ee:01
         Signal             : 78%
         Radio type         : 802.11n
         Channel            : 6
    BSSID 3                 : 11:22:33:44:55:66
         Signal             : 90%
         Radio type         : 802.11ac
         Channel            : 149

SSID 2 :
    Network type            : Infrastructure
    Authentication          : Open
    Encryption              : None
    BSSID 1                 : 00:11:22:33:44:55
         Signal             : 40%
         Radio type         : 802.11g
         Channel            : 1
";

        let networks = parse_netsh_wlan_networks(sample);
        assert_eq!(networks.len(), 2);

        let home = &networks[0];
        assert_eq!(home.ssid, "HomeFiber");
        assert_eq!(home.authentication, "WPA2-Personal");
        assert_eq!(home.encryption, "CCMP");
        assert_eq!(home.band, "Mixed");
        assert_eq!(home.signal, 90);
        assert_eq!(home.bssids.len(), 2);
        assert_eq!(home.bssids[0].bssid, "AA:BB:CC:DD:EE:01");
        assert_eq!(home.bssids[0].signal, 78);
        assert_eq!(home.bssids[0].frequency, "2.4 GHz");
        assert_eq!(home.bssids[1].frequency, "5 GHz");

        let hidden = &networks[1];
        assert_eq!(hidden.ssid, "<Hidden SSID>");
        assert_eq!(hidden.band, "2.4 GHz");
        assert_eq!(hidden.signal, 40);
    }

    #[test]
    fn parse_netsh_wlan_interface_selects_connected_case_insensitively() {
        let sample = "\
There are 2 interfaces on the system:

    Name                   : Wi-Fi 2
    Description            : Secondary Adapter
    Physical address       : 00:11:22:33:44:55
    State                  : disconnected

    Name                   : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201
    Physical address       : aa:bb:cc:dd:ee:ff
    State                  : Connected
    SSID                   : StudioNet
    AP BSSID               : 12:34:56:78:9a:bc
    Receive rate (Mbps)    : 866.7
    Transmit rate (Mbps)   : 780.2
    Signal                 : 88%
    Channel                : 36
";

        let active = parse_netsh_wlan_interface(sample).expect("connected interface should be found");
        assert_eq!(active.name, "Wi-Fi");
        assert_eq!(active.mac, "AA:BB:CC:DD:EE:FF");
        assert_eq!(active.ssid, "StudioNet");
        assert_eq!(active.bssid, "12:34:56:78:9A:BC");
        assert_eq!(active.signal, 88);
        assert_eq!(active.channel, 36);
        assert_eq!(active.receive_rate, 867);
        assert_eq!(active.transmit_rate, 780);
    }
}
