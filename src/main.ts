import './styles.css';
import { GeneSynthApp } from './ui/app.ts';

const mount = document.getElementById('app');
if (!mount) {
  throw new Error('Failed to find #app mount element');
}

new GeneSynthApp(mount);
