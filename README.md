# Nginx Config

Nginx Config is a browser-based editor for Nginx sites, HTTP and HTTPS bindings, and routes. It keeps the workspace in the current browser and exports a complete `nginx.conf` containing all configured sites.

## Development

Use Node.js 24. From the repository root, run:

```sh
npm ci
npm run dev
```

Vite prints the development URL. Run `npm test` to check configuration generation and `npm run build` to produce the static site in `dist/`.

## Export a configuration

1. Edit the example site or add a site. Enter the hostnames, listen port, and protocol. For HTTPS, enter the paths to the certificate and private key on the Nginx machine.
2. Add routes for serving static files, proxying to another HTTP service, or redirecting. A static route appends the request URI to its document root. For example, `/assets/logo.png` with a root of `/var/www/example` resolves to `/var/www/example/assets/logo.png`.
3. Use **Export config** to download the preview as `nginx.conf`. The file contains top-level `events` and `http` blocks. The generated file uses `/etc/nginx/mime.types` for static MIME types and `/etc/ssl/certs/ca-certificates.crt` for HTTPS upstream verification. Adjust these paths if your Nginx distribution stores them elsewhere.
4. With the required files in place on the destination machine, validate the export with `nginx -t -c /absolute/path/to/nginx.conf` before deploying it.

## GitHub Pages

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The **GitHub Pages** workflow tests and builds the app on pushes to `master` and can also run manually from the **Actions** tab. View the site at the URL shown in the deploy job. If the project uses a custom domain, configure it in the repository’s Pages settings.
