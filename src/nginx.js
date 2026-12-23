const serverLabel = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const serverName = new RegExp(`^(?:\\*\\.)?${serverLabel}(?:\\.${serverLabel})*$`, 'i');
const locationPrefix = /^\/[a-zA-Z0-9._~/-]*$/;
const unsafeValue = /["\\\u0000-\u001f\u007f$]/;

export const routeTypes = {
  static: 'Static files',
  proxy: 'Reverse proxy',
  redirect: 'Redirect',
};

export function newRoute(id, path = '') {
  return { id, path, type: 'static', root: '', upstream: '', destination: '', status: '302' };
}

export function newSite(id, routeId) {
  return {
    id,
    title: '',
    hosts: '',
    protocol: 'http',
    port: '80',
    certificate: '',
    key: '',
    routes: [newRoute(routeId, '/')],
  };
}

export function exampleSite() {
  const site = newSite('example', 'example-root');
  return {
    ...site,
    title: 'Example site',
    hosts: 'example.com',
    routes: [{ ...site.routes[0], root: '/var/www/example' }],
  };
}

function isAbsoluteFile(value) {
  return value.startsWith('/') && !unsafeValue.test(value);
}

function webUrl(value) {
  const parts = /^https?:\/\/([^/?#]+)([/?#].*)?$/i.exec(value);
  if (!parts || parts[1].endsWith(':') || unsafeValue.test(value) || /\s/.test(value)) return null;
  try {
    const url = new URL(value);
    if (parts[1].includes('@') || url.port === '0') return null;
    return { protocol: url.protocol, value: url.origin + (parts[2] || '') };
  } catch {
    return null;
  }
}

function isRedirectTarget(value) {
  if (value.startsWith('/')) {
    return !value.startsWith('//') && !/\s/.test(value) && !unsafeValue.test(value);
  }
  return Boolean(webUrl(value));
}

export function validateSites(sites) {
  const issues = [];
  const bindings = new Map();
  const protocols = new Map();

  for (const site of sites) {
    const label = site.title.trim() || 'Untitled site';
    const report = (field, message, routeId) => issues.push({ siteId: site.id, label, field, message, routeId });
    const hosts = site.hosts.trim().toLowerCase().split(/\s+/);
    const port = Number(site.port);

    if (!site.title.trim()) report('title', 'Enter a site name.');
    if (!hosts.every((name) => name === '_' || (name.length <= 253 && serverName.test(name)))) {
      report('hosts', 'Enter hostnames separated by spaces, such as example.com www.example.com.');
    }

    if (!/^\d+$/.test(site.port) || port < 1 || port > 65535) {
      report('port', 'Enter a port from 1 to 65535.');
    } else {
      if (protocols.has(port) && protocols.get(port) !== site.protocol) {
        report('port', 'HTTP and HTTPS sites must listen on different ports.');
      }
      protocols.set(port, site.protocol);
      for (const host of hosts) {
        const binding = `${port}:${host}`;
        if (bindings.has(binding)) {
          report('hosts', `${host} already uses port ${port}.`);
        }
        bindings.set(binding, site.id);
      }
    }

    if (site.protocol === 'https') {
      if (!isAbsoluteFile(site.certificate.trim())) report('certificate', 'Enter an absolute certificate path.');
      if (!isAbsoluteFile(site.key.trim())) report('key', 'Enter an absolute private key path.');
    }

    const paths = new Set();
    if (!site.routes.length) report('routes', 'Add at least one route.');
    for (const route of site.routes) {
      const path = route.path.trim();
      if (!locationPrefix.test(path)) {
        report('path', 'Enter a path prefix beginning with /, such as /assets/.', route.id);
      } else if (paths.has(path)) {
        report('path', `The path ${path} already has a route on this site.`, route.id);
      }
      paths.add(path);

      if (route.type === 'static' && !isAbsoluteFile(route.root.trim())) {
        report('root', 'Enter an absolute document root.', route.id);
      }
      if (route.type === 'proxy') {
        const upstream = route.upstream.trim();
        if (!webUrl(upstream) || /[?#]/.test(upstream)) {
          report('upstream', 'Enter an HTTP or HTTPS upstream URL without a query or fragment.', route.id);
        }
      }
      if (route.type === 'redirect' && !isRedirectTarget(route.destination.trim())) {
        report('destination', 'Enter an absolute path or an HTTP or HTTPS URL.', route.id);
      }
      if (route.type === 'redirect' && !['301', '302', '307', '308'].includes(route.status)) {
        report('status', 'Choose a redirect status code.', route.id);
      }
    }
  }
  return issues;
}

function quoted(value) {
  return `"${value.trim()}"`;
}

function renderRoute(route) {
  const lines = [`        location ${route.path.trim()} {`];
  if (route.type === 'static') {
    lines.push(
      `            root ${quoted(route.root)};`,
      '            index index.html;',
      '            try_files $uri $uri/ =404;',
    );
  }
  if (route.type === 'proxy') {
    const upstream = webUrl(route.upstream.trim());
    lines.push(
      `            proxy_pass ${quoted(upstream.value)};`,
      '            proxy_set_header X-Real-IP $remote_addr;',
      '            proxy_set_header X-Forwarded-For $remote_addr;',
      '            proxy_set_header X-Forwarded-Host $host;',
      '            proxy_set_header X-Forwarded-Proto $scheme;',
    );
    if (upstream.protocol === 'https:') {
      lines.push(
        '            proxy_ssl_server_name on;',
        '            proxy_ssl_verify on;',
        '            proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;',
      );
    }
  }
  if (route.type === 'redirect') {
    lines.push(`            return ${route.status} ${quoted(route.destination)};`);
  }
  lines.push('        }');
  return lines.join('\n');
}

function renderServer(site) {
  const tls = site.protocol === 'https';
  const lines = [
    '    server {',
    `        listen ${Number(site.port)}${tls ? ' ssl' : ''};`,
    `        server_name ${site.hosts.trim().toLowerCase().split(/\s+/).join(' ')};`,
  ];
  if (tls) {
    lines.push(
      '',
      `        ssl_certificate ${quoted(site.certificate)};`,
      `        ssl_certificate_key ${quoted(site.key)};`,
    );
  }
  lines.push('', site.routes.map(renderRoute).join('\n\n'), '    }');
  return lines.join('\n');
}

export function compileConfig(sites) {
  const issues = validateSites(sites);
  if (issues.length || !sites.length) return { issues, config: '' };
  const config = [
    'events {}',
    '',
    'http {',
    '    include /etc/nginx/mime.types;',
    '    default_type application/octet-stream;',
  ];
  if (sites.some((site) => site.protocol === 'https')) {
    config.push('    ssl_protocols TLSv1.2 TLSv1.3;');
  }
  config.push('', sites.map(renderServer).join('\n\n'), '}', '');
  return { issues, config: config.join('\n') };
}
