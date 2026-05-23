/** CRA bakes this at `npm run build` — set REACT_APP_API_URL in the environment. */
export const API_BASE =
  process.env.REACT_APP_API_URL || 'http://localhost:8000/api';
