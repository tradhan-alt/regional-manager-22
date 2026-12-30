# Regional Manager 22 — Frontend GitHub Pages

Folder ini berisi frontend saja. Jangan menambahkan `Code.gs`, token, API key, atau data Google Sheets ke repository publik.

## Sebelum aplikasi dipakai

1. Siapkan Apps Script backend STAGING memakai paket terpisah.
2. Deploy Web App STAGING dengan **Execute as: Me** dan **Who has access: Anyone**.
3. Buka `index.html`, cari `const GAS_BRIDGE_URL` di bagian JavaScript integrasi, lalu ganti placeholder dengan URL deployment STAGING yang diakhiri `?bridge=1`.
4. Pastikan origin GitHub Pages tetap `https://tradhan-alt.github.io` atau sesuaikan `ALLOWED_PARENT_ORIGIN` di `Bridge.html` pada project Apps Script STAGING.
5. Upload `index.html` ke root repository `tradhan-alt/regional-manager-22`, lalu aktifkan GitHub Pages dari branch `main`, folder `/ (root)`.

Jangan arahkan frontend uji ke deployment produksi.
