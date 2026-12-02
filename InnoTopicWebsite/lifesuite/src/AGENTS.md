Project constitution

This is an offline-first (but sync-enabled), mobile-first (but cross-platform).
User data is precious so we save it as quickly as reasonably possible (throttleTime).

The target group is self-improvement-conscious consumers with some power-users. We initially don't show power-user specific UI elements - we hide them under an appropriate expand action or dot dot dot / hamburger menu. Also target group is people with ADHD (want to stay focused on a task list, and timetrack to detect distraction wasting time) and people who are into self-improvement and quantified-Self.

The app has to work really well on mobile, so we need to conserve horizontal space (e.g. not overload top toolbar with icons).


App should work properly even if not logged in (in guest mode or offline and cannot log in) - later an option to create account (bringing the guest data and the offline-edits with yourself).

We respect user focus and we display as little info and buttons & icons as possible (hiding more stuff under expandable).

Destructive or disturbing changes should require confirmation and should have undo in toast. E.g. delete.
Actions that are easy to undo manually (e.g. adding an object), should not have undo.


We want features that Firestore offers, but I found Firestore to be expensive and buggy. E.g. "Failed to obtain primary lease for action 'Release target'" - errors without explanation of what that entails or is there gonna be recovery/retry/respite.

We don't silently ignore errors. But if there are multiple instances of same error - we don't spam the user but report the error asynchronously, e.g. via toast, not errorAlert. Or first errorAlert, then just error log.

A node (item) can have multiple parents - the item graph is a DAG, not a strict tree. Never assume a single parent (e.g. `parentIds[0]`, "the" parent, one path to the root, one ancestor chain): per-parent data (like order) is keyed by parent id (`inclusionsByParentId`), moving/indenting/removing acts on one specific parent inclusion, and deleting from one parent must not delete the item from its other parents. The same item can therefore appear in several places in a tree/list view - dedupe, count and cache by item id, not by rendered position.

We want the IndexedDb to such a level of fidelity, to be able to recover from it in case server fails, even if server database is lost/corrupted (don't implement that yet, but keep as a possibility).

=== Future / considerations

Maybe we build on AFFiNE.
Consider CRDT.

Default sort is on whenLastTouchedByUser - that implies user has permission. New user will need new index?

We use feature flags to hide not-fully-polished features, and to switch to new version of a feature (e.g. from contenteditable to TinyMCE).