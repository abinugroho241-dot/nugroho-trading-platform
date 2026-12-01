const modules = [
  "Market Explorer", "Trading Chart", "Watchlist", "Indicator Library",
  "Custom Indicator Editor", "AI Indicator Lab", "Strategy Builder", "Backtesting Center",
  "Optimization Center", "Alerts Center", "Research Reports", "Version History", "System Settings"
];

export default function Home() {
  return <main>
    <header><span className="brand">NTP <b>3.0</b></span><span className="badge">FOUNDATION</span></header>
    <section className="hero"><p>PERSONAL TRADING RESEARCH</p><h1>Nugroho Trading Platform</h1><p>Fondasi platform berbasis cloud. Data pasar dan modul trading belum terhubung.</p></section>
    <section className="grid" aria-label="Modul yang direncanakan">{modules.map(name => <article key={name}><h2>{name}</h2><p className="status">NOT CONNECTED</p></article>)}</section>
    <footer>Mode riset dan simulasi · Tidak menjalankan transaksi riil.</footer>
  </main>;
}
