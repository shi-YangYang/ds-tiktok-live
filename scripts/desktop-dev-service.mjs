import { watchSettings } from './build-settings.mjs';

// This process inherits a private pipe from the native owner. Even a Rust
// rebuild during the *first* UI build must not leave a service behind.
const lostOwner = () => process.exit(0);
process.stdin.once('end', lostOwner);
process.stdin.resume();
await watchSettings();
await import('../server.mjs'); // signals FISH_READY only after the real socket is listening
process.stdin.off('end', lostOwner); // server.mjs now handles shutdown and its workers
