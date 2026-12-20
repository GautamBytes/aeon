import { createRoot } from 'react-dom/client';
import '../src/app/globals.css';
import { Estate } from '../src/components/Estate';
import Lab from '../src/app/lab/page';

const site = new URL(document.baseURI);
const hash = location.hash;
if (
  location.pathname === site.pathname &&
  ['#film', '#replay', '#tests', '#build'].includes(hash)
) {
  location.replace(new URL('evidence/' + hash, site));
} else {
  const lab = location.pathname === new URL('lab/', site).pathname;
  createRoot(document.getElementById('root')!).render(lab ? <Lab /> : <Estate />);
}
