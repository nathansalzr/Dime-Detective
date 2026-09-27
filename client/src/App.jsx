import { useEffect, useState } from 'react';
import { api } from './api/client.js';

export default function App() {
  const [health, setHealth] = useState('checking…');

  useEffect(() => {
    api
      .get('/health')
      .then((data) => setHealth(data.status))
      .catch(() => setHealth('unreachable'));
  }, []);

  return (
    <main>
      <h1>🔍 Dime Detective</h1>
      <p>API status: {health}</p>
    </main>
  );
}
