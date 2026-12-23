import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileConfig, exampleSite, newRoute, newSite } from './nginx.js';

test('exports all sites and their configured actions', () => {
  const example = exampleSite();
  const gateway = {
    ...newSite('gateway', 'gateway-root'),
    title: 'Gateway',
    hosts: 'API.example.com www.api.example.com',
    protocol: 'https',
    port: '443',
    certificate: '/etc/nginx/tls/server.crt',
    key: '/etc/nginx/tls/server.key',
    routes: [
      { ...newRoute('upstream', '/'), type: 'proxy', upstream: 'https://upstream.example.com' },
      { ...newRoute('moved', '/old/'), type: 'redirect', destination: '/new/', status: '301' },
    ],
  };
  const { config, issues } = compileConfig([example, gateway]);
  assert.deepEqual(issues, []);
  assert.match(config, /^events \{\}\n\nhttp \{/);
  assert.match(config, /listen 80;\n +server_name example\.com;/);
  assert.match(config, /root "\/var\/www\/example";/);
  assert.match(config, /listen 443 ssl;\n +server_name api\.example\.com www\.api\.example\.com;/);
  assert.match(config, /ssl_certificate_key "\/etc\/nginx\/tls\/server\.key";/);
  assert.match(config, /proxy_pass "https:\/\/upstream\.example\.com";/);
  assert.match(config, /proxy_ssl_verify on;/);
  assert.match(config, /return 301 "\/new\/";/);
  assert.ok(config.endsWith('}\n'));
});

test('keeps the upstream URI optional so Nginx can preserve the request URI', () => {
  const site = exampleSite();
  site.routes = [
    { ...newRoute('first', '/first/'), type: 'proxy', upstream: 'http://127.0.0.1:4000' },
    { ...newRoute('second', '/second/'), type: 'proxy', upstream: 'http://127.0.0.1:4000/' },
  ];
  const { config } = compileConfig([site]);
  assert.match(config, /proxy_pass "http:\/\/127\.0\.0\.1:4000";/);
  assert.match(config, /proxy_pass "http:\/\/127\.0\.0\.1:4000\/";/);
});

test('reports conflicting bindings and duplicate prefixes before export', () => {
  const first = exampleSite();
  const second = {
    ...first,
    id: 'second',
    port: '080',
    hosts: 'EXAMPLE.COM',
    routes: [...first.routes, { ...first.routes[0], id: 'same-path' }],
  };
  const { config, issues } = compileConfig([first, second]);
  assert.equal(config, '');
  assert.ok(issues.some(({ siteId, field }) => siteId === 'second' && field === 'hosts'));
  assert.ok(issues.some(({ routeId, field }) => routeId === 'same-path' && field === 'path'));
});

test('requires valid inputs for each route action', () => {
  const site = exampleSite();
  site.routes = [
    { ...newRoute('files', '/'), root: '/var/www/"example"' },
    { ...newRoute('upstream', '/api/'), type: 'proxy', upstream: 'http:///example.com' },
    { ...newRoute('moved', '/old/'), type: 'redirect', destination: 'example.com' },
  ];
  const { config, issues } = compileConfig([site]);
  assert.equal(config, '');
  assert.deepEqual(issues.map(({ field }) => field), ['root', 'upstream', 'destination']);
});
