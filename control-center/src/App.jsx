import { useState } from 'react';
import {
  Activity, Bot, Boxes, ChartNoAxesCombined, ChevronRight, CircleHelp,
  Command, Gauge, Globe2, Instagram, LayoutDashboard, LockKeyhole,
  Menu, Package, Search, Settings2, ShieldCheck, Sparkles, Store,
  Workflow, X
} from 'lucide-react';

const nav = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'Workspace' },
  { id: 'assistant', label: 'AI assistant', icon: Bot, group: 'Workspace', tag: 'Soon' },
  { id: 'products', label: 'Products & stock', icon: Package, group: 'Commerce' },
  { id: 'orders', label: 'Orders', icon: Boxes, group: 'Commerce' },
  { id: 'analytics', label: 'Sales analytics', icon: ChartNoAxesCombined, group: 'Commerce' },
  { id: 'seo', label: 'SEO intelligence', icon: Gauge, group: 'Growth' },
  { id: 'marketing', label: 'Social marketing', icon: Instagram, group: 'Growth' },
  { id: 'automation', label: 'Automations', icon: Workflow, group: 'Growth' },
  { id: 'settings', label: 'Connections & settings', icon: Settings2, group: 'System' },
];

const descriptions = {
  overview: ['Your commerce operations, in one place.', 'A live operational view will appear after Firebase and backend connections are configured.'],
  assistant: ['Your store operations copilot.', 'The assistant will be connected to approved store tools in a later implementation phase.'],
  products: ['Catalogue and inventory workspace.', 'Product reads and edits will use the existing Firestore catalogue. Existing product prices will not be changed by setup.'],
  orders: ['Order operations and fulfilment.', 'Customer information will remain protected behind admin authentication.'],
  analytics: ['Understand store performance.', 'Sales metrics will be calculated from verified order records, not sample numbers.'],
  seo: ['Technical and search performance.', 'Connect Search Console to import verified query, click and position data.'],
  marketing: ['Campaigns for Instagram and beyond.', 'Content generation and publishing will require connected accounts and approval permissions.'],
  automation: ['Repeatable workflows with safeguards.', 'Automations will start in review mode before any action can publish or modify store data.'],
  settings: ['Manage integrations and access.', 'Credentials belong in environment variables or provider consoles, never in browser code or Git.'],
};

function Metric({ label, value, note, icon: Icon }) {
  return <article className="metric"><div className="metric-top"><span>{label}</span><Icon size={17} /></div><strong>{value}</strong><small>{note}</small></article>;
}

export default function App() {
  const [active, setActive] = useState('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = nav.find(item => item.id === active) || nav[0];
  const page = descriptions[active];

  function selectPage(id) {
    setActive(id);
    setMobileOpen(false);
  }

  return <div className="shell">
    <aside className={mobileOpen ? 'sidebar open' : 'sidebar'}>
      <div className="brand"><div className="brand-mark"><Command size={19}/></div><div><b>STARDUST</b><span>AI CONTROL CENTER</span></div><button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={18}/></button></div>
      <div className="store-switch"><div className="store-avatar">S</div><div><b>StardustShop</b><span>Primary store</span></div><ChevronRight size={15}/></div>
      {['Workspace','Commerce','Growth','System'].map(group => <div className="nav-group" key={group}><p>{group}</p>{nav.filter(item => item.group === group).map(item => {
        const Icon = item.icon;
        return <button key={item.id} className={active === item.id ? 'nav-item active' : 'nav-item'} onClick={() => selectPage(item.id)}><Icon size={17}/><span>{item.label}</span>{item.tag && <em>{item.tag}</em>}</button>;
      })}</div>)}
      <div className="sidebar-bottom"><div className="security-note"><ShieldCheck size={16}/><span>Protected operations<br/><small>Approval-first controls</small></span></div><div className="profile"><div className="profile-avatar">AD</div><div><b>Store administrator</b><span>Account setup required</span></div></div></div>
    </aside>

    <main className="main">
      <header className="topbar"><button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={20}/></button><div className="breadcrumb">StardustShop <span>/</span> {current.label}</div><div className="top-actions"><div className="status-pill"><i/> Setup in progress</div><button className="icon-button" aria-label="Help"><CircleHelp size={18}/></button></div></header>
      <div className="content">
        <section className="welcome"><div><div className="eyebrow"><Sparkles size={14}/> COMMERCE INTELLIGENCE</div><h1>{active === 'overview' ? 'Your store, under control.' : current.label}</h1><p>{page[0]}</p></div><div className="welcome-date"><span>CONTROL PLANE</span><b>STARDUST / 01</b></div></section>

        {active === 'overview' ? <>
          <section className="hero-panel"><div className="hero-copy"><div className="hero-label"><span className="pulse"/> FOUNDATION PHASE</div><h2>One command center.<br/><span>Every store operation.</span></h2><p>Connect your existing storefront, catalogue and marketing tools without rebuilding the customer-facing website.</p><button className="primary-button" onClick={() => selectPage('settings')}>Configure connections <ChevronRight size={16}/></button></div><div className="orbital-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/><div className="core"><Command size={28}/></div><i className="satellite satellite-one"/><i className="satellite satellite-two"/><i className="satellite satellite-three"/></div></section>

          <div className="section-heading"><div><h3>Store snapshot</h3><p>Live metrics appear after secure data connection.</p></div><span className="muted-tag">AWAITING DATA</span></div>
          <section className="metrics"><Metric label="Orders" value="—" note="No data connection" icon={Boxes}/><Metric label="Revenue" value="৳ —" note="Verified order totals" icon={ChartNoAxesCombined}/><Metric label="Products" value="—" note="Firestore catalogue" icon={Package}/><Metric label="Site health" value="—" note="Checks not run yet" icon={Activity}/></section>

          <div className="section-heading"><div><h3>Implementation roadmap</h3><p>Build in safe, testable stages.</p></div></div>
          <section className="roadmap">
            <div className="roadmap-item done"><span className="step">01</span><div><b>Architecture foundation</b><p>Separate React control plane; preserve the HTML/JS storefront.</p></div><span className="state">STARTED</span></div>
            <div className="roadmap-item"><span className="step">02</span><div><b>Secure administrator access</b><p>Firebase Auth, admin authorization and protected API routes.</p></div><span className="state pending">NEXT</span></div>
            <div className="roadmap-item"><span className="step">03</span><div><b>Store data connection</b><p>Read products, stock and order summaries from existing data.</p></div><span className="state pending">PLANNED</span></div>
            <div className="roadmap-item"><span className="step">04</span><div><b>AI tools and approvals</b><p>SEO, content, inventory and controlled actions.</p></div><span className="state pending">PLANNED</span></div>
          </section>
        </> : <section className="module-panel"><div className="module-icon"><current.icon size={23}/></div><h2>{page[0]}</h2><p>{page[1]}</p><div className="notice"><LockKeyhole size={17}/><span>This module is not connected yet. It will remain read-only or inactive until authentication, permissions and its data source are verified.</span></div><button className="secondary-button" onClick={() => selectPage('settings')}>Go to connections <ChevronRight size={15}/></button></section>}

        <footer><span>STARDUST AI CONTROL CENTER <b>·</b> FOUNDATION 0.1.0</span><span><Globe2 size={13}/> Storefront remains independent</span></footer>
      </div>
    </main>
    {mobileOpen && <button className="scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation"/>}
  </div>;
}
