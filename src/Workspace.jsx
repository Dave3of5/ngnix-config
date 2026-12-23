import { useEffect, useId, useState } from 'react';
import {
  AlertCircle, ArrowUpRight, Check, ChevronDown, ChevronRight, Code, Copy, Download,
  FileCode, Globe, HardDrive, Network, Plus, Server, Trash2,
} from 'lucide-react';
import { compileConfig, exampleSite, newRoute, newSite, routeTypes } from './nginx.js';

const storageKey = 'nginx-config.workspace.v1';
const redirectStatuses = {
  301: '301 · Moved permanently',
  302: '302 · Found',
  307: '307 · Temporary redirect',
  308: '308 · Permanent redirect',
};

function id() {
  return Array.from(crypto.getRandomValues(new Uint32Array(3)), (part) => part.toString(36)).join('-');
}

function readWorkspace() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(saved?.sites) && saved.sites.every(isSite)) return saved;
  } catch {
    // Storage may be unavailable or the saved data may have been cleared.
  }
  return { sites: [exampleSite()], selectedId: 'example' };
}

function hasStrings(value, fields) {
  return value && fields.every((field) => typeof value[field] === 'string');
}

function isSite(site) {
  return hasStrings(site, ['id', 'title', 'hosts', 'port', 'certificate', 'key'])
    && ['http', 'https'].includes(site.protocol)
    && Array.isArray(site.routes)
    && site.routes.every((route) => hasStrings(route, ['id', 'path', 'root', 'upstream', 'destination'])
      && Object.hasOwn(routeTypes, route.type)
      && Object.hasOwn(redirectStatuses, route.status));
}

function Field({ label, value, onChange, options, placeholder, error, hint, inputMode, autoFocus }) {
  const hintId = useId();
  const props = {
    value,
    onChange: (event) => onChange(event.target.value),
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || hint ? hintId : undefined,
  };
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {options ? (
        <span className="select">
          <select {...props}>
            {Object.entries(options).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <ChevronDown size={16} aria-hidden="true" />
        </span>
      ) : (
        <input {...props} placeholder={placeholder} inputMode={inputMode} autoFocus={autoFocus} />
      )}
      {(error || hint) && <span id={hintId} className={error ? 'field-error' : 'field-hint'}>{error || hint}</span>}
    </label>
  );
}

function Sidebar({ sites, selectedId, selectSite, addSite, saved }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">N</div>
        <div>
          <div className="brand-name">Nginx Config</div>
          <div className="brand-caption">Configuration workspace</div>
        </div>
      </div>
      <nav className="site-nav" aria-label="Sites">
        <div className="site-nav-heading">
          <span>Sites</span>
          <span className="site-count">{sites.length}</span>
        </div>
        <ul className="site-list">
          {sites.map((site) => (
            <li key={site.id}>
              <button className="site-link" type="button" onClick={() => selectSite(site.id)}
                aria-current={selectedId === site.id ? 'page' : undefined}>
                <Globe size={17} aria-hidden="true" />
                <span className="site-link-text">
                  <strong>{site.title.trim() || 'Untitled site'}</strong>
                  <small>{site.hosts.trim().split(/\s+/)[0] || 'No hostname'}</small>
                </span>
                {selectedId === site.id && <ChevronRight size={15} className="selected-arrow" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
        <button className="add-site" type="button" onClick={addSite}>
          <Plus size={17} aria-hidden="true" /> Add site
        </button>
      </nav>
      <div className="storage-status" role="status">
        <HardDrive size={15} aria-hidden="true" />
        {saved ? 'Saved in this browser' : 'Browser storage unavailable'}
      </div>
    </aside>
  );
}

function SiteEditor({ site, issues, updateSite, removeSite, focusTitle }) {
  const binding = (field) => ({
    value: site[field],
    onChange: (value) => updateSite({ [field]: value }),
    error: issues.find((issue) => issue.field === field && !issue.routeId)?.message,
  });

  function updateRoute(routeId, patch) {
    updateSite({ routes: site.routes.map((route) => route.id === routeId ? { ...route, ...patch } : route) });
  }

  return (
    <>
      <div className="site-heading">
        <div className="site-emblem"><Globe size={24} aria-hidden="true" /></div>
        <div className="site-heading-text">
          <h1>{site.title.trim() || 'Untitled site'}</h1>
          <p>{site.hosts.trim() || 'No hostname'} <span aria-hidden="true">·</span> {site.protocol.toUpperCase()}{site.port && ` :${site.port}`}</p>
        </div>
      </div>
      <section className="card" aria-labelledby="bindings-heading">
        <div className="card-heading">
          <Server size={19} aria-hidden="true" />
          <h2 id="bindings-heading">Site and bindings</h2>
        </div>
        <div className="card-content field-grid">
          <Field label="Site name" placeholder="My website" autoFocus={focusTitle} {...binding('title')} />
          <Field label="Server names" placeholder="example.com www.example.com"
            hint="Separate hostnames with spaces." {...binding('hosts')} />
          <Field label="Protocol" options={{ http: 'HTTP', https: 'HTTPS' }}
            {...binding('protocol')} onChange={(protocol) => {
              const standardPort = site.protocol === 'http' ? '80' : '443';
              const port = site.port === standardPort ? (protocol === 'https' ? '443' : '80') : site.port;
              updateSite({ protocol, port });
            }} />
          <Field label="Listen port" inputMode="numeric" placeholder="80" {...binding('port')} />
          {site.protocol === 'https' && (
            <>
              <Field label="TLS certificate path" placeholder="/etc/nginx/tls/site.crt" {...binding('certificate')} />
              <Field label="TLS private key path" placeholder="/etc/nginx/tls/site.key" {...binding('key')} />
            </>
          )}
        </div>
      </section>
      <section className="card routes-card" aria-labelledby="routes-heading">
        <div className="card-heading">
          <Network size={19} aria-hidden="true" />
          <h2 id="routes-heading">Routes</h2>
          <button className="button secondary small heading-action" type="button"
            onClick={() => updateSite({ routes: [...site.routes, newRoute(id())] })}>
            <Plus size={16} aria-hidden="true" /> Add route
          </button>
        </div>
        <div className="card-content routes">
          {site.routes.length === 0 && <p className="muted">Add a route to serve files, proxy requests, or redirect visitors.</p>}
          {site.routes.map((route, index) => (
            <RouteEditor key={route.id} route={route} index={index}
              issues={issues.filter((issue) => issue.routeId === route.id)}
              update={(patch) => updateRoute(route.id, patch)}
              remove={() => updateSite({ routes: site.routes.filter((item) => item.id !== route.id) })} />
          ))}
        </div>
      </section>
      <div className="site-actions">
        <button className="button danger" type="button" onClick={removeSite}>
          <Trash2 size={15} aria-hidden="true" /> Delete site
        </button>
      </div>
    </>
  );
}

function RouteEditor({ route, index, issues, update, remove }) {
  const binding = (field) => ({
    value: route[field],
    onChange: (value) => update({ [field]: value }),
    error: issues.find((issue) => issue.field === field)?.message,
  });
  return (
    <fieldset className="route">
      <legend className="sr-only">Route {index + 1}</legend>
      <div className="route-heading">
        <span className="route-icon"><Code size={16} aria-hidden="true" /></span>
        <span className="route-path">{route.path.trim() || 'New route'}</span>
        <span className="route-type">{routeTypes[route.type]}</span>
        <button className="icon-button remove-route" type="button" onClick={remove}
          aria-label={`Remove route ${index + 1}`} title="Remove route">
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="field-grid">
        <Field label="Path prefix" placeholder="/assets/" {...binding('path')} />
        <Field label="Action" options={routeTypes} {...binding('type')} />
        <div className="field-wide">
          {route.type === 'static' && (
            <Field label="Document root" placeholder="/var/www/site"
              hint="Nginx appends the request path to this directory." {...binding('root')} />
          )}
          {route.type === 'proxy' && (
            <Field label="Upstream URL" placeholder="http://127.0.0.1:4000"
              hint="Add a path component to replace the matching request prefix." {...binding('upstream')} />
          )}
          {route.type === 'redirect' && <Field label="Destination" placeholder="https://example.com/new" {...binding('destination')} />}
        </div>
        {route.type === 'redirect' && <Field label="Status code" options={redirectStatuses} {...binding('status')} />}
      </div>
    </fieldset>
  );
}

function CodeLine({ line }) {
  const parts = /^(\s*)([a-z_][a-z_0-9]*)(.*)$/.exec(line);
  if (!parts) return line;
  return <>{parts[1]}<span className="directive">{parts[2]}</span>{parts[3]}</>;
}

function ConfigPreview({ config, issues, siteCount, copyStatus, onCopy, selectSite }) {
  const lines = config ? config.trimEnd().split('\n') : [];
  return (
    <section className="preview" aria-labelledby="preview-heading">
      <div className="preview-heading">
        <FileCode size={19} aria-hidden="true" />
        <h2 id="preview-heading">Configuration preview</h2>
      </div>
      <div className="preview-file">
        <span>nginx.conf</span>
        <button className="copy-button" onClick={onCopy} type="button" disabled={!config}>
          {copyStatus === 'Copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copyStatus === 'Copied' ? 'Copied' : 'Copy'}
        </button>
      </div>
      {lines.length ? (
        <pre className="config-code" aria-label="Generated Nginx configuration"><code>
          {lines.map((line, index) => (
            <span className="code-line" key={index}><span className="line-number" aria-hidden="true">{index + 1}</span><CodeLine line={line} />{'\n'}</span>
          ))}
        </code></pre>
      ) : (
        <div className="preview-empty">
          <AlertCircle size={20} aria-hidden="true" />
          <p>{siteCount ? 'Complete these fields to generate a configuration.' : 'Add a site to generate a configuration.'}</p>
          {Boolean(issues.length) && <ul>{issues.map((issue, index) => (
            <li key={index}><button type="button" onClick={() => selectSite(issue.siteId)}>{issue.label}</button> · {issue.message}</li>
          ))}</ul>}
        </div>
      )}
      <div className="preview-footer">
        <span><i className={config ? 'status-dot' : 'status-dot pending'} />{config ? 'Ready to export' : 'Waiting for input'}</span>
        {lines.length > 0 && <span>{lines.length} lines</span>}
      </div>
      {copyStatus && <p className="copy-feedback" role="status">{copyStatus === 'Copied' ? 'Configuration copied.' : copyStatus}</p>}
    </section>
  );
}

export default function App() {
  const [workspace, setWorkspace] = useState(readWorkspace);
  const [saved, setSaved] = useState(true);
  const [focusId, setFocusId] = useState(null);
  const [copyStatus, setCopyStatus] = useState('');
  const { sites, selectedId } = workspace;
  const selected = sites.find((site) => site.id === selectedId) || sites[0];
  const { config, issues } = compileConfig(sites);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(workspace));
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }, [workspace]);

  useEffect(() => {
    if (!copyStatus) return undefined;
    const timer = window.setTimeout(() => setCopyStatus(''), 2500);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  function selectSite(siteId) {
    setFocusId(null);
    setWorkspace((current) => ({ ...current, selectedId: siteId }));
  }

  function addSite() {
    const site = newSite(id(), id());
    setFocusId(site.id);
    setWorkspace((current) => ({ sites: [...current.sites, site], selectedId: site.id }));
  }

  function updateSite(patch) {
    setWorkspace((current) => ({
      ...current,
      sites: current.sites.map((site) => site.id === selected.id ? { ...site, ...patch } : site),
    }));
  }

  function removeSite() {
    if (!window.confirm(`Delete ${selected.title.trim() || 'this site'} and its routes?`)) return;
    setWorkspace((current) => {
      const position = current.sites.findIndex((site) => site.id === selected.id);
      const remaining = current.sites.filter((site) => site.id !== selected.id);
      return { sites: remaining, selectedId: (remaining[position] || remaining[position - 1])?.id };
    });
  }

  function download() {
    const blobUrl = URL.createObjectURL(new Blob([config], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = 'nginx.conf';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(config);
      setCopyStatus('Copied');
    } catch {
      setCopyStatus('Clipboard unavailable. Use Export config to save the file.');
    }
  }

  return (
    <div className="app-shell">
      <Sidebar sites={sites} selectedId={selected?.id} selectSite={selectSite} addSite={addSite} saved={saved} />
      <div className="main-shell">
        <header className="toolbar">
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={15} aria-hidden="true" /><strong>Sites</strong></div>
          <button className="button primary" type="button" disabled={!config} onClick={download}>
            <Download size={17} aria-hidden="true" /> Export config
          </button>
        </header>
        <main className="workspace">
          <div className="editor">
            {selected ? (
              <SiteEditor key={selected.id} site={selected} issues={issues.filter((issue) => issue.siteId === selected.id)}
                updateSite={updateSite} removeSite={removeSite} focusTitle={focusId === selected.id} />
            ) : (
              <div className="empty-editor">
                <div className="site-emblem"><Globe size={24} aria-hidden="true" /></div>
                <h1>No sites configured</h1>
                <button className="button primary" type="button" onClick={addSite}><Plus size={17} aria-hidden="true" /> Add a site</button>
              </div>
            )}
          </div>
          <div className="preview-column">
            <ConfigPreview config={config} issues={issues} siteCount={sites.length}
              copyStatus={copyStatus} onCopy={copy} selectSite={selectSite} />
            <a className="docs-link" href="https://nginx.org/en/docs/beginners_guide.html#conf_structure"
              target="_blank" rel="noreferrer">
              Nginx configuration guide <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </main>
      </div>
    </div>
  );
}
