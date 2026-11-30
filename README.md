# Neon Atelier PRO

Local-first ComfyUI asset and prompt manager featuring **Foundry Studio**, **Desktop Velvet Browse**, and **Mobile Velvet Gallery**.

## Quick Start (Windows — No Node.js Required)

1. Extract the Neon Atelier PRO archive.
2. Double-click **`start-local.bat`**.
3. Your browser opens automatically at **`http://localhost:8000`**.

- **Zero Node.js or build tools**: The production bundle (`prebuilt/`) is already prebuilt and served by `local_server.py`.
- **Automatic Python fallback**: If Python 3 is not installed on your Windows PC, `start-local.bat` automatically downloads a self-contained official portable Python runtime into `.\runtime\python\` (no installer wizard or admin rights required).
- **Single-instance safety**: Double-clicking `start-local.bat` while the server is already running opens a new browser tab to your active session instead of starting a duplicate server.
- **Clean shutdown**: Press `Ctrl+C` or close the console window to stop the server cleanly.

## Phone / Mobile Access (Same Wi-Fi Network)

`local_server.py` binds to `0.0.0.0:8000` and displays your PC's local Wi-Fi URL on startup (for example, `http://192.168.1.42:8000`).

1. Ensure your phone is connected to the same Wi-Fi network as your PC.
2. Open the **Phone (Wi-Fi)** URL printed by `start-local.bat` in your mobile browser to launch **Mobile Velvet Gallery**.
3. If Windows Defender Firewall blocks the connection from your phone, run **`setup-firewall.bat`** once. It adds an inbound rule for TCP port `8000` scoped strictly to **Private** networks (never Public). Run `setup-firewall.bat remove` to delete the rule anytime.

> **Note on Browser Storage (IndexedDB)**: Library data is stored locally in your browser's IndexedDB per origin (`localhost:8000` on PC, `<LAN-IP>:8000` on phone). Use **Settings → Full Library Backup** to export or transfer your library between origins or devices.

## macOS / Linux

Run `./start-local.sh` (requires Python 3.8+).

## Developer Build (Optional)

End users do not need Node.js. If you modify TypeScript/React source files under `src/`, rebuild the prebuilt `dist/` bundle with:

```bash
npm install
npm run build
```
