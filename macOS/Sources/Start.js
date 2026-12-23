"use strict";

// Runs last, once every view and action is defined.
applyAppearance();
loadOnlineView(view);
renderPage();
playerBar();
// Sign-ins are kept between launches; show them as connected again without a prompt.
if (hasAppleMusic) post("checkAppleMusic", {silent: true});
for (const provider of new Set([...(preferences.linked || []), onlineSource()])) {
  if (provider !== "local" && providerNames[provider]) accountAction(provider, "verifyProvider", true);
}
