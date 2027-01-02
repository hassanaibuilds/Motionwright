/** Returned with the motion pack's first tool load (ADR 0021). */
export const MOTION_SKILL = `# Motion recipes

Optional help with a special effect, a chart or a 3D move. Decide the idea and the scenes first; a recipe never decides them.
1. motion_recipes_find with plain words for the kind of video ("bar chart race", "logo sting", "3D website flyover").
2. motion_recipe_read the best match and take the technique you need from it.
3. Then use the video tools (video_write needs the video skill's composition contract; recipes never override it).

Rules
- Craft recipes (ids starting craft-) are about timing and easing in general.
- A recipe lists libraries it needs; pass them in video_write libs. Never load libraries from the network.
- Recipes are guidance, not a script: adapt to the user's brief, brand kit and target.
- No recipe fits: build from the video skill's rules, and say nothing about missing recipes.`
