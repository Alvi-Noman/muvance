import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../common/styles.css';
import { Themed } from './Themed';
import { Palette } from './Palette';
import { PeekFrame } from './PeekFrame';
import { Suggestions } from './Suggestions';

document.documentElement.style.background = 'transparent';
document.body.style.background = 'transparent';

const mode = location.hash.slice(1);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Themed>
      {mode === 'palette' ? <Palette /> : mode === 'peek' ? <PeekFrame /> : <Suggestions />}
    </Themed>
  </StrictMode>,
);
