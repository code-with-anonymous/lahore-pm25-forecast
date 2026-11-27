// Archive mode (`npm run build:archive`): a static deployment with no Python server.
// The Explorer reads the saved hold-out test-run predictions instead of calling the API.
export const ARCHIVE = import.meta.env.VITE_ARCHIVE === "1";
