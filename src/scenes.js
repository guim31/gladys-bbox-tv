// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// The volume is already controllable from a scene ("control a device"). These
// actions add what a device feature cannot say: a message shown on the TV
// screen, and an application started by its name.
// -----------------------------------------------------------------------------

export const SCENE_ACTIONS = {
  async show_message(hub, { fields = {} }) {
    await hub.showMessage(fields.device || null, fields.message);
    return {};
  },

  async launch_app(hub, { fields = {} }) {
    const app = await hub.launchApp(fields.device || null, fields.application);
    return { application: app.name };
  },
};
