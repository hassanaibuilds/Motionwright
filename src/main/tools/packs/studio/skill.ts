/** Returned with the studio pack's first tool load (ADR 0021). Studio tools are core, so this is short. */
export const STUDIO_SKILL = `# Studio: direction, questions, plan

- New request that can be read in clearly different ways: one studio_ask_questions card, at most 4 questions, the first option your recommendation with a short reason. Ask only what changes the result. Never ask what the user already told you, what the brand kit answers, or more than once per answer.
- Clear request: do not ask; write DIRECTION.md, put your own choices under "Assumed", and go on.
- Before a long or costly build (a video, several images): studio_show_plan and wait for approval. After asking or showing a plan, end your turn.
- Keep the files current: DIRECTION.md when the goal changes, a new line in DECISIONS.md for decisions and corrections ("no red", "logo bottom right"), studio_update_plan as steps finish. These are shown to you every turn; the chat history may be compacted.
- Something missing from the files: studio_search_chat before you ask or guess.
- Destination first: look it up with studio_destination_presets and pass its id to creative tools. Say "documented" limits as platform rules; call app defaults what they are.
- YouTube upload text: run studio_check_platform_metadata on the title, description and chapters and fix every error before you show them.`
