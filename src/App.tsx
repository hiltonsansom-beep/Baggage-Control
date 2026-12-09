// Phase 0 placeholder and look-and-feel preview. This is throwaway: the real
// screens start in later phases. It exists so the theme can be judged on a phone.
import './App.css';

export function App() {
  return (
    <div className="preview">
      <main className="preview-main">
        <header className="preview-header">
          <h1>Baggage Control</h1>
          <p className="muted">Packing is the first day of the holiday. Start it well.</p>
        </header>

        <section className="card">
          <div className="card-row">
            <h2>Example trip</h2>
            <span className="muted">12 of 30 packed</span>
          </div>
          <div className="progress" role="img" aria-label="12 of 30 packed">
            <div className="progress-fill" style={{ width: '40%' }} />
          </div>
          <button className="primary" type="button">
            Open trip
          </button>
        </section>

        <section className="card sand">
          <h2>Clothes</h2>
          <p className="muted">Secondary cards sit on warm sand.</p>
        </section>

        <section className="card">
          <span className="chip">Sunglasses are in the cabin bag. Good call.</span>
          <span className="chip warn">Power bank is in the suitcase. The airline will have thoughts.</span>
        </section>
      </main>

      <nav className="tabbar" aria-label="Preview of the bottom bar">
        <span className="tab active">Trips</span>
        <span className="tab">Masterfile</span>
        <span className="tab">Tasks</span>
        <span className="tab">Settings</span>
      </nav>
    </div>
  );
}
