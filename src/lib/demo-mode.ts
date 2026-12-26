/**
 * Whether the site is only a demo: made-up conversations, no model and no searches. It is one
 * unless CHAT_LIVE is `on`, so a key left in the settings is not enough to start a model.
 */
export const isDemoMode = () => process.env.CHAT_LIVE?.trim().toLowerCase() !== "on";
