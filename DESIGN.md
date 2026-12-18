# ReCheck interface guide

Design for the moment a tester switches between the product under test and ReCheck.
On returning, they should immediately see the bug, the build, what remains unanswered
and what saving will do. Keep the procedure and its evidence more prominent than navigation.
Use the state names and behavior in [PLAN.md](PLAN.md).

## Screen hierarchy

**Shared frame** — One slim top bar with the ReCheck wordmark, project switcher and
account menu. Center a 74rem workspace. Within a project, use a short breadcrumb for
location. One prominent action per task. No marketing hero, permanent empty sidebar,
decorative analytics, emoji controls, background effects or inert buttons.

**Issues** — For a new account, lead with Create project. Inside a project, show the project
name and Report bug followed by search, status filter and count. Use a semantic table with
key, linked title, severity, state and updated time. Give titles the most space. Keep keys
monospaced. Put filters and page number in the URL. Reset the page when filters change.
Back restores the list.
On small screens group each issue under its title with labelled metadata. Distinguish
“No bugs reported” with Report bug from “No matching bugs” with Clear filters.

**Report and edit** — Use a single column with permanent labels. Group title, environment,
severity and optional observed behavior above ordered action / expected result pairs. Support add,
remove and move up/down by keyboard. Focus a new step, preserve typed content on errors,
and move focus to the first invalid field on submit. No drag-only controls. Explain locked
editing and the transition to In progress before it happens.

**Bug detail** — Start with the key, title, status and next permitted action. Keep the
current instructions on the left. The 20rem right column shows environment and run history.
Each history entry shows date, build, verdict and step counts. Expand it to read the
original procedure and failure notes. Clearly label the snapshot. Display an explicit
“No runs yet” before the first test. Verified bugs offer Run regression.

**Verification** — Use a dedicated page that leaves room for long instructions. Show ordered
step numbers, action, expected outcome and a labelled radio group per step. Use Pass, Fail
and Blocked with text and distinct symbols. Start unanswered. Reveal the failure note
directly below a failed choice. Explain when Blocked becomes available. Preserve the
tester's input while correcting answers. If the only preceding Fail becomes Pass, keep any
now-invalid Blocked answer visible and focusable. Link to the affected step, explain the
conflict and require a correction before submission. Never silently change an answer.

Keep the tested build, answered count, outcome summary and submission together. Distinguish
“4 of 4 answered” from “3 passed”. Show the first missing requirement with a link to it.
Once complete, use **Submit and verify** or **Submit and reopen**. During a request, prevent
duplicate submissions and announce progress. After confirmation, show the updated state
and newest run on the bug page. Warn before leaving an unsaved draft. Don't imply autosave.

## Layout and visual language

- Import [theme.css](client/src/styles/theme.css) once. Use its semantic variables in
  component CSS Modules. Keep raw palette values in the theme. Add a token when a
  new shared role appears. Use native form semantics even when styling the controls.
- Light canvas, white work surfaces, graphite type and cobalt actions. Reserve green,
  red and amber for pass, failure and blocked outcomes. Pair each with words. Use fine
  dividers within a procedure, a single outline around the group and no nested cards.
  Use the stronger control border for inputs. Shadows belong to overlays.
- Use the system sans at 14px for body text, 13px for secondary labels, 16px for section
  headings and 22–28px for the page title at default zoom. Use medium or semibold for
  hierarchy. Keep monospace for keys and builds. Use sentence case and specific verbs.
- Work on a 4px scale. Use 8px within controls, 12–16px within groups, 24px between groups
  and 32px before a new section. Use one consistent set of line icons with text labels
  or accessible names. Use 36px minimum control height and 44px for compact screens or touch.
- Keep the summary in normal reading order. At wide widths it may sit beside the steps.
  Below 60rem, stack the columns, show build and progress before the steps and place submit
  after them. Below 40rem, use 16px gutters, wrap metadata and give outcomes a full row.
  Keep the same form and focus order across widths. Avoid fixed bars covering controls.
- Use short color or opacity feedback. Respect reduced motion. Avoid layout animation,
  perpetual shimmer, confetti and decorative transitions. Keep copy direct and factual.

## Recovery and acceptance

| Situation | User experience |
| --- | --- |
| Loading or unavailable data | Keep the page structure. Announce loading. A failed load offers Retry and never looks like an empty project. |
| Validation error | Describe the correction beside the field, connect it with `aria-describedby` and retain all other answers. |
| Lost response | Keep the draft. Say “Couldn’t confirm the result.” Offer to check history before submitting again. |
| Stale revision | Explain that the report changed. Keep answers visible for comparison and offer the latest report. Never overwrite or silently reapply. |
| Session expired | Explain the need to sign in again. Keep sensitive notes out of URLs and persistent browser storage. |

Before accepting a screen, try 360px, 768px and 1440px widths, 200% zoom, keyboard alone,
long unbroken strings, slow requests and a failed request. Check for clipped content,
horizontal page scrolling and hidden focus. Use fieldsets and legends, logical headings,
visible focus and announced status changes. Target 4.5:1 for normal text and 3:1 for
meaningful graphical boundaries. Confirm the task still makes sense without color.
