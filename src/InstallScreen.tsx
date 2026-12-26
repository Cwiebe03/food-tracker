export function InstallScreen() {
  return (
    <main>
      <img className="logo" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" />
      <h1>Add this to your home screen first</h1>
      <p>
        The home screen app and Safari keep separate data. Anything logged here in Safari may not
        show up in the app, so logging only works from the home screen.
      </p>
      <ol className="card steps">
        <li>
          Tap the <strong>Share</strong> button (a square with an arrow pointing up). If you don’t
          see it, tap <strong>•••</strong> first.
        </li>
        <li>
          Scroll down and tap <strong>Add to Home Screen</strong>.
        </li>
        <li>
          If you see <strong>Open as Web App</strong>, leave it on. Then tap <strong>Add</strong>.
        </li>
        <li>
          Close Safari and open <strong>Food</strong> from your home screen.
        </li>
      </ol>
    </main>
  )
}
