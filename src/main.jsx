import { render } from 'preact';
import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/fraunces/opsz-italic.css';
import '@fontsource-variable/instrument-sans/index.css';
import './styles.css';
import { App } from './app.jsx';

render(<App />, document.getElementById('app'));
