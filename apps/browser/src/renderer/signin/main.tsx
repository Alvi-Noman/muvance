import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../common/styles.css';
import { SignIn } from './SignIn';

document.documentElement.classList.add('signin');
document.body.style.background =
  'radial-gradient(60rem 40rem at 120% -10%, color-mix(in srgb, var(--space-2) 10%, transparent), transparent 60%), var(--canvas)';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SignIn />
  </StrictMode>,
);
