import { useState } from 'react';
import { iosNotSafari, isIOS, useInstall } from './install';

// Icônes de Safari dessinées (partager, ajouter à l'écran d'accueil) pour que la personne les reconnaisse.
const ShareIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5H16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const AddIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M12 8.5v7M8.5 12h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const MenuIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <circle cx="12" cy="5.5" r="1.8" fill="currentColor" />
    <circle cx="12" cy="12" r="1.8" fill="currentColor" />
    <circle cx="12" cy="18.5" r="1.8" fill="currentColor" />
  </svg>
);

// Installer l'appli : bouton direct quand le navigateur le permet, sinon les étapes de son téléphone.
export function InstallGuide({ onInstalled }: { onInstalled?: () => void }) {
  const { mode, installed, promptInstall } = useInstall();
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const after = (
    <p className="install-after">
      Ouvre ensuite <b>CovoitGo</b> depuis ton écran d’accueil
      {isIOS ? ' et reconnecte-toi une fois : on reprend là où tu en es.' : ' : tout est déjà prêt.'}
    </p>
  );

  if (installed || done) {
    return (
      <div className="install-box ok">
        <strong>✓ L’appli est installée</strong>
        {!installed && after}
      </div>
    );
  }

  if (mode === 'prompt') {
    return (
      <div className="install-box">
        <button
          className="primary big"
          onClick={async () => {
            if (await promptInstall()) {
              setDone(true);
              onInstalled?.();
            }
          }}
        >
          📲 Installer CovoitGo
        </button>
        <small className="install-note">Gratuit, sans passer par un magasin d’applis, et ça ne prend que quelques secondes.</small>
      </div>
    );
  }

  if (isIOS && iosNotSafari) {
    return (
      <div className="install-box">
        <ol className="install-steps">
          <li>
            <span className="step-icon">🧭</span>
            <span>
              Sur iPhone, l’installation se fait depuis <b>Safari</b>. Copie le lien, puis colle-le dans Safari.
            </span>
          </li>
        </ol>
        <button
          className="ghost small"
          onClick={() => {
            navigator.clipboard
              ?.writeText(window.location.origin + import.meta.env.BASE_URL.replace(/^\./, ''))
              .then(() => setCopied(true))
              .catch(() => {});
          }}
        >
          {copied ? '✓ Lien copié' : 'Copier le lien'}
        </button>
      </div>
    );
  }

  if (mode === 'guide') {
    return (
      <div className="install-box">
        {isIOS ? (
          <ol className="install-steps">
            <li>
              <span className="step-icon blue">
                <ShareIcon />
              </span>
              <span>
                Touche <b>Partager</b> dans la barre de Safari
              </span>
            </li>
            <li>
              <span className="step-icon">
                <AddIcon />
              </span>
              <span>
                Choisis <b>Sur l’écran d’accueil</b> (fais défiler si besoin)
              </span>
            </li>
            <li>
              <span className="step-icon brand">✓</span>
              <span>
                Touche <b>Ajouter</b>, en haut à droite
              </span>
            </li>
          </ol>
        ) : (
          <ol className="install-steps">
            <li>
              <span className="step-icon">
                <MenuIcon />
              </span>
              <span>
                Ouvre le <b>menu</b> du navigateur (les trois points)
              </span>
            </li>
            <li>
              <span className="step-icon">
                <AddIcon />
              </span>
              <span>
                Choisis <b>Installer l’application</b> ou <b>Ajouter à l’écran d’accueil</b>
              </span>
            </li>
          </ol>
        )}
        {after}
      </div>
    );
  }

  return (
    <div className="install-box">
      <p className="install-after">Ton navigateur ne propose pas l’installation : ouvre covoitgo.paceapp.fr sur ton téléphone pour l’installer.</p>
    </div>
  );
}
