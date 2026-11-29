<p align="center">
  <img src="src/assets/forion-logo.png" alt="Forion Utility Suite logo" width="84" height="84" />
</p>

<h1 align="center">Forion Utility Suite</h1>

<p align="center">
  Offline-first desktop utility suite for files, media, PDFs, text, and network diagnostics.
</p>

<p align="center">
  <a href="#-english">🇺🇸 English</a> | <a href="#-bahasa-indonesia">🇮🇩 Bahasa Indonesia</a>
</p>

---

## 🇺🇸 English

Forion Utility Suite is a cross-platform, offline-first desktop utility app for Windows, Linux, and macOS. Built with React, TypeScript, Tauri v2, and Rust, core workflows run locally without requiring Node.js/Express, PHP/Laravel, or cloud APIs at runtime.

Current project version: **0.9.0**.

### Active Modules & Features

- **Dashboard & Diagnostics**: Displays OS details, CPU architecture, local IP data, gateway status, runtime mode, and grouped quick-access utility cards (*Files & Media*, *Text & Generators*, *Network & Advanced*) with local search and category filtering.
- **QR Generator**: Generates QR codes for text, URLs, Wi-Fi, WhatsApp, email, and vCard/contact payloads with live SVG preview, optional center logo with scan protection, and PNG/SVG export.
- **Image Converter**: Converts and compresses batches of local images to JPEG, PNG, WebP, AVIF, BMP, TIFF, ICO, TGA, QOI, PNM, and SVG (plus Windows HEIC/HEIF decoding via bundled `libheif`), with EXIF/GPS inspection, lossless Privacy Clean Only metadata stripping, EXIF orientation normalization, quick export presets, resize controls, default output folder fallback, and Rust progress events.
- **PDF Tools**: Merges PDFs (preserving per-page `MediaBox` and `Resources`), splits PDFs per page or by page range extraction (`1-5, 8, 12-15`) using isolated object traversal, builds PDFs from images, renders PDF pages to PNG via bundled Google PDFium, and reads, edits, or clears PDF metadata (`Info` dictionary and XMP).
- **Text Utilities**: Formats JSON, encodes/decodes Base64 and URLs, generates slugs, and counts characters/words locally.
- **Hash Checker**: Computes MD5, SHA-1, and SHA-256 digests with a streaming Rust file reader, single-file reference hash verification, and side-by-side 2-file hash comparison.
- **Network Toolkit**: Checks local IP details, DNS lookup, ping latency, TCP port availability, HTTP status, session diagnostics history (Re-run, Copy, Clear), local subnet ARP/UDP discovery, and Windows Wi-Fi scanning with channel occupancy ratings.
- **Advanced Tools**: Includes UUID generation, timestamp conversion, regex testing, JWT decoding, and HEX/RGB/HSL color conversion.
- **YouTube Downloader**: Downloads video or audio using bundled `yt-dlp` and `ffmpeg`/`ffprobe`, with dynamic format/resolution selection, subtitle download options, sequential multi-URL and playlist queueing, monotonic multi-stream and merge progress tracking, cross-route persistent download state, default output folder fallback, and in-app `yt-dlp` updates.
- **Settings**: Persists theme mode (`System`, `Dark`, `Light` using Forion's natural green palette), default output folder, window geometry preferences, app metadata, and signed update checks via Tauri plugins.

### Core Tech Stack

- **Tauri v2**: Desktop shell, native commands, updater, process, dialog, and store plugins.
- **Rust**: Local backend for file, image, PDF, hash, network, media download, and system operations.
- **React 19 + TypeScript**: Frontend application layer.
- **Vite 8**: Frontend development server and production bundler.
- **Tailwind CSS v4**: Theme tokens and styling system.

---

### Folder Structure

```text
.
├─ .github/
│  └─ workflows/
├─ scripts/
├─ src/
│  ├─ app/
│  ├─ assets/
│  │  └─ forion-logo.png
│  ├─ components/
│  ├─ data/
│  ├─ features/
│  ├─ generated/
│  ├─ hooks/
│  ├─ lib/
│  ├─ pages/
│  ├─ services/
│  └─ types/
├─ src-tauri/
│  ├─ capabilities/
│  ├─ icons/
│  │  └─ forion-source.png
│  ├─ resources/
│  │  ├─ pdfium/
│  │  ├─ tools/
│  │  │  ├─ libheif/
│  │  │  └─ yt-dlp/
│  │  └─ standards-oui.ieee.org.txt
│  └─ src/
├─ updater/
│  └─ update.json
├─ index.html
├─ package.json
└─ vite.config.ts
```

---

### Prerequisites

Before installing or building the project, make sure your machine has:

1. **Node.js** v20 or newer.
2. **Rust stable toolchain** installed through `rustup`.
3. **Tauri v2 OS prerequisites** for your platform:
   - [Tauri v2 Prerequisites](https://v2.tauri.app/start/prerequisites/)
   - [Tauri v2 + Vite Quickstart](https://v2.tauri.app/start/frontend/vite/)

On Windows, install the Microsoft C++ Build Tools / MSVC toolchain. On Linux, install the GTK/WebKit packages required by Tauri. On macOS, install Xcode Command Line Tools.

---

### Installation

Install frontend and Tauri CLI dependencies from the project root:

```bash
npm install
```

When changing the version in `package.json`, run:

```bash
npm run sync:version
```

This syncs `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, and `src/generated/app-version.ts`. The same sync script runs automatically before `dev`, `build`, `preview`, and the generic `tauri` script.

---

### Development

Run a browser-only preview:

```bash
npm run dev
```

Run the full desktop app with the Rust/Tauri backend:

```bash
npm run tauri -- dev
```

---

### Build Commands

Build the production frontend:

```bash
npm run build
```

Build the desktop app for the active platform:

```bash
npm run tauri -- build
```

The Tauri build compiles the frontend first, then compiles the Rust app and packages the platform bundle. On Windows, `src-tauri/tauri.windows.conf.json` limits bundle output to **NSIS** installers, so MSI is intentionally skipped.

The wrapper `scripts/run-tauri-build.mjs` runs the local Tauri CLI from `node_modules`, clears old bundled outputs for installer builds, and on Windows redirects temporary build files to `.forion-build-temp` in the project root.

---

### Windows Packaging

Build the standard NSIS setup installer:

```bash
npm run tauri:installer
```

Installer output is written to:

```text
src-tauri/target/release/bundle/nsis/
```

If `TAURI_SIGNING_PRIVATE_KEY` is available during the build, Tauri also generates the signed updater artifacts required by the auto-updater.

Build a no-bundle portable release executable:

```bash
npm run tauri:portable
```

Main executable output:

```text
src-tauri/target/release/forion-utility-suite.exe
```

For a portable ZIP, preserve the `resources/` directory layout alongside the executable:

```text
resources/pdfium/windows-x64/pdfium.dll
resources/tools/yt-dlp/yt-dlp.exe
resources/tools/yt-dlp/ffmpeg.exe
resources/tools/yt-dlp/ffprobe.exe
```

Do not flatten `pdfium.dll` into the same directory as the executable if PDF-to-image needs to run from the portable package. The GitHub release workflow also packages and uploads a portable ZIP artifact for Windows after the Tauri release step.

---

### Updater

The Tauri updater is enabled in `src-tauri/tauri.conf.json` with:

- `createUpdaterArtifacts: true`
- `tauri-plugin-updater`
- `tauri-plugin-process` for relaunching after install
- Update endpoint: `https://github.com/Firmandez/Forion-Utility-Suite/releases/latest/download/latest.json`
- Frontend check/update flow in `src/features/settings/SettingsWorkspace.tsx`
- Permissions in `src-tauri/capabilities/default.json`

Signed updater builds require the Tauri signing key:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY="YOUR_PRIVATE_KEY"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD="YOUR_OPTIONAL_PASSWORD"
npm run tauri:installer
```

The GitHub Actions workflow reads the same values from repository secrets named `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

Release flow:

1. Update the version in `package.json`.
2. Run `npm run sync:version`.
3. Commit and push the version changes to `main`.
4. Run `npm run git:tag` to create and push `v<version>`, which triggers `.github/workflows/release.yml`.
5. Wait for CI to finish creating the draft GitHub Release with the NSIS installer, `.sig` file, `latest.json` updater manifest, and portable `.zip`.
6. Review the release notes in the draft GitHub Release, then click **Publish release** so `/releases/latest/download/latest.json` automatically serves the new release.

Legacy note: `updater/update.json` is retained only for older `<= v0.8.0` builds that still point to `raw.githubusercontent.com/.../updater/update.json`. New releases (`v0.8.1+`) use `latest.json` generated automatically by `tauri-action` without extra manual commits.

---

### PDFium Notes

PDF-to-image rendering uses `pdfium-render` and bundled native Google PDFium libraries. Supported resource folders in `src-tauri/resources/pdfium/` are:

```text
src-tauri/resources/pdfium/windows-x64/pdfium.dll
src-tauri/resources/pdfium/linux-x64/libpdfium.so
src-tauri/resources/pdfium/macos-x64/libpdfium.dylib
src-tauri/resources/pdfium/macos-arm64/libpdfium.dylib
```

Platform-specific Tauri config files include the matching resources during packaging:

- `src-tauri/tauri.windows.conf.json`
- `src-tauri/tauri.linux.conf.json`
- `src-tauri/tauri.macos.conf.json`

Keep these files intact when building or distributing Forion. The app checks bundled PDFium resources first and falls back to a system PDFium installation if available.

---

### Known Limitations

- Native file and folder picking requires host OS permissions.
- Wi-Fi scanning currently supports Windows only; Linux and macOS support is planned.
- Network operations depend on firewall rules, adapter permissions, and OS network policy.
- Building inside heavily sandboxed or virtualized environments can trigger Rust file-lock or permission errors. A standard local developer machine is recommended.

---

### License & Credits

- **License**: MIT.
- **pdfium-render**: Rust wrapper by **ajrcarey** for binding Google PDFium. Licensed under MIT. [GitHub Repository](https://github.com/ajrcarey/pdfium-render)
- **Google PDFium**: C++ PDF rendering engine by Google LLC. Licensed under BSD 3-Clause. [Official PDFium Site](https://pdfium.googlesource.com/pdfium/)
- **libheif**: HEIF/HEIC file format decoder by strukturag. Licensed under LGPL. [GitHub Repository](https://github.com/strukturag/libheif). Bundled on Windows using LGPL-licensed `libde265` for decoding only (excludes GPL `x265` encoder).
- **yt-dlp**: Media downloader CLI. Released into the public domain under the Unlicense. [GitHub Repository](https://github.com/yt-dlp/yt-dlp)
- **FFmpeg**: Media processing tools (`ffmpeg` and `ffprobe`) used for stream merging and audio extraction. [Official FFmpeg Site](https://ffmpeg.org/)

---

## 🇮🇩 Bahasa Indonesia

Forion Utility Suite adalah aplikasi desktop *cross-platform* dan *offline-first* untuk Windows, Linux, dan macOS. Dibangun dengan React, TypeScript, Tauri v2, dan Rust agar alur kerja utama berjalan lokal tanpa bergantung pada Node.js/Express, PHP/Laravel, atau API cloud saat runtime.

Versi proyek saat ini: **0.9.0**.

### Modul & Fitur Aktif

- **Dashboard & Diagnostics**: Menampilkan detail OS, arsitektur CPU, data IP lokal, status gateway, mode runtime, serta pengelompokan kartu utilitas (*Files & Media*, *Text & Generators*, *Network & Advanced*) lengkap dengan pencarian dan filter kategori lokal.
- **QR Generator**: Membuat QR code untuk teks, tautan, Wi-Fi, WhatsApp, email, dan vCard/kontak dengan pratinjau SVG langsung, logo tengah opsional beserta proteksi pemindaian, serta ekspor PNG/SVG.
- **Image Converter**: Mengonversi dan mengompresi gambar lokal secara batch ke JPEG, PNG, WebP, AVIF, BMP, TIFF, ICO, TGA, QOI, PNM, dan SVG (serta dekode HEIC/HEIF di Windows lewat `libheif` yang dibundel), dilengkapi inspeksi EXIF/GPS, penghapusan metadata lossless (*Privacy Clean Only*), normalisasi orientasi EXIF, preset ekspor cepat, opsi resize, fallback folder output default, dan progress event dari Rust.
- **PDF Tools**: Menggabungkan PDF (mempertahankan `MediaBox` dan `Resources` per halaman), memecah PDF per halaman atau ekstraksi rentang halaman (`1-5, 8, 12-15`) dengan traversal objek terisolasi, membuat PDF dari gambar, merender halaman PDF ke PNG memakai Google PDFium yang dibundel, serta membaca, mengedit, atau menghapus metadata PDF (`Info` dictionary dan XMP).
- **Text Utilities**: Memformat JSON, encode/decode Base64 dan URL, membuat slug, serta menghitung karakter dan kata secara lokal.
- **Hash Checker**: Menghitung checksum MD5, SHA-1, dan SHA-256 memakai pembaca streaming di Rust, verifikasi hash referensi, serta mode perbandingan 2 file secara berdampingan.
- **Network Toolkit**: Mengecek detail IP lokal, DNS lookup, latensi ping, ketersediaan port TCP, status HTTP, riwayat diagnostik sesi (*Re-run*, *Copy*, *Clear*), pemindaian subnet ARP/UDP, serta pemindai Wi-Fi dan analisis kepadatan channel di Windows.
- **Advanced Tools**: Berisi generator UUID, konversi timestamp, pengujian regex, decoding JWT, dan konversi warna HEX/RGB/HSL.
- **YouTube Downloader**: Mengunduh video atau audio menggunakan `yt-dlp` dan `ffmpeg`/`ffprobe` yang dibundel, dengan deteksi format/resolusi dinamis, opsi unduh subtitle, antrean sekuensial multi-URL dan playlist, progres multi-stream dan tahap merge yang monoton, status unduhan persisten saat berpindah halaman, fallback folder output default, dan pembaruan `yt-dlp` langsung dari aplikasi.
- **Settings**: Menyimpan mode tema (`System`, `Dark`, `Light` dengan palet hijau natural Forion), folder output default, preferensi posisi/ukuran jendela, metadata aplikasi, dan pemeriksaan update bertanda tangan melalui plugin Tauri.

### Stack Utama

- **Tauri v2**: Shell desktop, native command, updater, process, dialog, dan store plugin.
- **Rust**: Backend lokal untuk operasi file, gambar, PDF, hash, jaringan, unduhan media, dan sistem.
- **React 19 + TypeScript**: Lapisan aplikasi frontend.
- **Vite 8**: Development server dan bundler produksi frontend.
- **Tailwind CSS v4**: Token tema dan sistem styling.

---

### Struktur Folder

```text
.
├─ .github/
│  └─ workflows/
├─ scripts/
├─ src/
│  ├─ app/
│  ├─ assets/
│  │  └─ forion-logo.png
│  ├─ components/
│  ├─ data/
│  ├─ features/
│  ├─ generated/
│  ├─ hooks/
│  ├─ lib/
│  ├─ pages/
│  ├─ services/
│  └─ types/
├─ src-tauri/
│  ├─ capabilities/
│  ├─ icons/
│  │  └─ forion-source.png
│  ├─ resources/
│  │  ├─ pdfium/
│  │  ├─ tools/
│  │  │  ├─ libheif/
│  │  │  └─ yt-dlp/
│  │  └─ standards-oui.ieee.org.txt
│  └─ src/
├─ updater/
│  └─ update.json
├─ index.html
├─ package.json
└─ vite.config.ts
```

---

### Prasyarat

Sebelum menginstal atau membangun proyek, pastikan mesin Anda memiliki:

1. **Node.js** v20 atau lebih baru.
2. **Rust stable toolchain** melalui `rustup`.
3. **Tauri v2 OS prerequisites** sesuai platform:
   - [Tauri v2 Prerequisites](https://v2.tauri.app/start/prerequisites/)
   - [Tauri v2 + Vite Quickstart](https://v2.tauri.app/start/frontend/vite/)

Di Windows, pasang Microsoft C++ Build Tools / MSVC toolchain. Di Linux, pasang paket GTK/WebKit yang diperlukan Tauri. Di macOS, pasang Xcode Command Line Tools.

---

### Instalasi

Instal dependensi frontend dan Tauri CLI dari root proyek:

```bash
npm install
```

Saat mengubah versi di `package.json`, jalankan:

```bash
npm run sync:version
```

Script ini menyelaraskan `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, dan `src/generated/app-version.ts`. Script yang sama berjalan otomatis sebelum `dev`, `build`, `preview`, dan script generik `tauri`.

---

### Development

Jalankan pratinjau browser saja:

```bash
npm run dev
```

Jalankan aplikasi desktop penuh dengan backend Rust/Tauri:

```bash
npm run tauri -- dev
```

---

### Perintah Build

Build frontend produksi:

```bash
npm run build
```

Build aplikasi desktop untuk platform aktif:

```bash
npm run tauri -- build
```

Build Tauri mengompilasi frontend terlebih dahulu, lalu mengompilasi aplikasi Rust dan membuat paket sesuai platform. Di Windows, `src-tauri/tauri.windows.conf.json` membatasi output bundle ke **NSIS**, sehingga MSI sengaja dilewati.

Wrapper `scripts/run-tauri-build.mjs` menjalankan Tauri CLI lokal dari `node_modules`, membersihkan output bundle lama untuk build installer, dan di Windows mengarahkan file sementara build ke `.forion-build-temp` di root proyek.

---

### Packaging Windows

Build installer NSIS standar:

```bash
npm run tauri:installer
```

Output installer ditulis ke:

```text
src-tauri/target/release/bundle/nsis/
```

Jika `TAURI_SIGNING_PRIVATE_KEY` tersedia saat build, Tauri juga membuat artifact bertanda tangan yang dibutuhkan auto-updater.

Build executable release tanpa bundle installer:

```bash
npm run tauri:portable
```

Output executable utama:

```text
src-tauri/target/release/forion-utility-suite.exe
```

Untuk ZIP portable, pertahankan struktur direktori `resources/` bersama executable:

```text
resources/pdfium/windows-x64/pdfium.dll
resources/tools/yt-dlp/yt-dlp.exe
resources/tools/yt-dlp/ffmpeg.exe
resources/tools/yt-dlp/ffprobe.exe
```

Jangan *flatten* `pdfium.dll` ke folder yang sama dengan executable jika fitur PDF-to-image harus tetap berjalan di paket portable. Workflow rilis GitHub juga mengemas dan mengunggah artifact ZIP portable untuk Windows setelah langkah rilis Tauri selesai.

---

### Updater

Updater Tauri aktif di `src-tauri/tauri.conf.json` dengan:

- `createUpdaterArtifacts: true`
- `tauri-plugin-updater`
- `tauri-plugin-process` untuk relaunch setelah install
- Endpoint update: `https://github.com/Firmandez/Forion-Utility-Suite/releases/latest/download/latest.json`
- Alur check/update frontend di `src/features/settings/SettingsWorkspace.tsx`
- Permission di `src-tauri/capabilities/default.json`

Build updater bertanda tangan memerlukan signing key Tauri:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY="PRIVATE_KEY_ANDA"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD="PASSWORD_OPSIONAL_ANDA"
npm run tauri:installer
```

Workflow GitHub Actions memakai nilai yang sama dari repository secrets bernama `TAURI_SIGNING_PRIVATE_KEY` dan `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

Alur rilis:

1. Ubah versi di `package.json`.
2. Jalankan `npm run sync:version`.
3. Commit dan push perubahan versi ke `main`.
4. Jalankan `npm run git:tag` untuk membuat dan push `v<version>`, yang akan memicu `.github/workflows/release.yml`.
5. Tunggu CI selesai membuat draft GitHub Release berisi installer NSIS, file `.sig`, manifest `latest.json`, serta ZIP portable.
6. Tinjau catatan rilis di draft GitHub Release, lalu klik **Publish release** agar endpoint `/releases/latest/download/latest.json` otomatis melayani versi terbaru.

Catatan kompatibilitas: `updater/update.json` dipertahankan hanya sebagai fallback legacy untuk build lama (`<= v0.8.0`). Mulai `v0.8.1+`, `latest.json` dihasilkan otomatis oleh `tauri-action` tanpa commit tambahan.

---

### Catatan PDFium

Rendering PDF-to-image menggunakan `pdfium-render` dan pustaka native Google PDFium yang dibundel. Folder resource yang didukung di `src-tauri/resources/pdfium/` adalah:

```text
src-tauri/resources/pdfium/windows-x64/pdfium.dll
src-tauri/resources/pdfium/linux-x64/libpdfium.so
src-tauri/resources/pdfium/macos-x64/libpdfium.dylib
src-tauri/resources/pdfium/macos-arm64/libpdfium.dylib
```

File konfigurasi Tauri per platform memasukkan resource yang sesuai saat packaging:

- `src-tauri/tauri.windows.conf.json`
- `src-tauri/tauri.linux.conf.json`
- `src-tauri/tauri.macos.conf.json`

Jangan hapus file-file ini saat build atau distribusi Forion. Aplikasi memeriksa PDFium yang dibundel terlebih dahulu, lalu fallback ke instalasi PDFium sistem jika tersedia.

---

### Batasan yang Diketahui

- Pemilihan file dan folder native memerlukan izin dari OS.
- Pemindaian Wi-Fi saat ini hanya mendukung Windows; dukungan Linux dan macOS direncanakan.
- Operasi jaringan dapat berbeda tergantung firewall, izin adapter, dan kebijakan jaringan OS.
- Build di lingkungan yang terlalu tersandbox atau virtual dapat memicu masalah file lock atau izin Rust. Mesin lokal developer standar lebih disarankan.

---

### Lisensi & Kredit

- **Lisensi**: MIT.
- **pdfium-render**: Wrapper Rust oleh **ajrcarey** untuk binding Google PDFium. Berlisensi MIT. [Repositori GitHub](https://github.com/ajrcarey/pdfium-render)
- **Google PDFium**: Engine rendering PDF C++ oleh Google LLC. Berlisensi BSD 3-Clause. [Situs Resmi PDFium](https://pdfium.googlesource.com/pdfium/)
- **libheif**: Decoder format berkas HEIF/HEIC oleh strukturag. Berlisensi LGPL. [Repositori GitHub](https://github.com/strukturag/libheif). Dibundel di Windows menggunakan `libde265` berlisensi LGPL hanya untuk dekode (mengecualikan encoder GPL `x265`).
- **yt-dlp**: CLI pengunduh media berlisensi Unlicense. [Repositori GitHub](https://github.com/yt-dlp/yt-dlp)
- **FFmpeg**: Tool pemrosesan media (`ffmpeg` dan `ffprobe`) untuk penggabungan stream dan ekstraksi audio. [Situs Resmi FFmpeg](https://ffmpeg.org/)
