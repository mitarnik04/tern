// Tern status plugin for OpenCode. Tern copies this file to its data folder and hands it to
// OpenCode sessions it starts (OPENCODE_CONFIG_CONTENT). It reports when a session works, is done,
// needs a permission or failed, as OSC 777 notifications in the format of the Warp plugins, which
// Tern reads to show the session status. Outside Tern it does nothing.
export const TernStatus = async () => {
  if (process.env.TERM_PROGRAM_NAME !== 'tern') return {};
  const send = (event) => {
    try {
      process.stdout.write(`\x1b]777;notify;tern;${JSON.stringify({ v: 1, agent: 'opencode', event })}\x07`);
    } catch { /* no terminal */ }
  };
  return {
    event: async ({ event }) => {
      switch (event.type) {
        case 'session.status':
          if (event.properties?.status?.type === 'busy') send('prompt_submit');
          break;
        case 'session.idle': send('stop'); break;
        case 'session.error': send('stop_failure'); break;
        case 'permission.updated':
        case 'permission.asked': send('permission_request'); break;
        default:
      }
    },
  };
};
