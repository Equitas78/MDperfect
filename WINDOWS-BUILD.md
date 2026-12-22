# Building `MD-Perfect.exe` (Standalone Windows Desktop App)

MD Perfect ships with a native **Tauri v2 + Rust** desktop shell (`src-tauri/`) that compiles into a standalone Windows executable named **`MD-Perfect.exe`**.

## What `MD-Perfect.exe` Does Natively on Windows
- **Multi-folder `.md` / `.mdc` scanner**: Pick any Windows folders (such as `C:\Users\<you>\.cursor\skills-cursor`, project repos, or documentation directories) from the **Folders** tab in the sidebar.
- **Persistent watched folders**: Your folder list is saved in `%APPDATA%\MD-Perfect\watched-folders.json` and automatically re-scanned on every launch.
- **Live background file watching**: Uses Rust `notify` to watch all configured folders recursively and refresh automatically when files change on disk.
- **Direct disk saving**: Edits made in MD Perfect save straight back to the `.md` / `.mdc` file on disk with zero browser permission prompts.
- **One-click Harness Cockpit**: Open any scanned `.harness/` or `.cursor/skills` folder directly in the **Harness** tab.

---

## Option A: Build Locally on Windows (Recommended)

### Prerequisites
1. **Node.js 20+** — https://nodejs.org/
2. **Rust toolchain (MSVC)** — https://rustup.rs/
3. **Visual Studio C++ Build Tools** (Desktop development with C++) & **WebView2** (pre-installed on Windows 10/11).

### One-Command Build (PowerShell)
```powershell
.\scripts\build-windows.ps1
```

This compiles the frontend and Rust shell and copies the standalone executable to:
- **`release\MD-Perfect.exe`** (portable standalone binary—run directly from anywhere)
- **`src-tauri\target\release\bundle\nsis\`** (Windows setup installer)
- **`src-tauri\target\release\bundle\msi\`** (Windows MSI installer)

### Development Mode on Windows
```powershell
npm run desktop:dev
```

---

## Option B: Build Automatically via GitHub Actions (No Local Rust Needed)

Push this repository to GitHub and trigger the **`Build MD-Perfect.exe (Windows)`** workflow under **Actions** (or push a tag like `v1.0.0`). GitHub builds on `windows-latest` and attaches:
- **`MD-Perfect-Windows-Portable`** (`MD-Perfect.exe`)
- **`MD-Perfect-Windows-Installers`** (`.exe` NSIS + `.msi` installers)
