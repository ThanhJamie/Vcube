<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=thanh -->

# SDD ledger — plan: docs/superpowers/plans/2026-11-17-3d-viewer-consistency.md

Spec: docs/superpowers/specs/2026-11-17-3d-viewer-consistency-design.md
Workspace: main (dirty by prior uncommitted mock work). Ruling: execute in current tree, no worktree/commit — repo rule says owner commits per phase; a worktree would omit the uncommitted baseline. Cost if wrong: review packages use file snapshots instead of commits.
Review packaging: file snapshots in `.superpowers/sdd/.../task-N/base/` + `diff -u` because commits are forbidden.

## Preflight conflict scan

| Tasks sharing file/interface | Produces → consumes | Finding / ruling |
|---|---|---|
| T1 → T3,T4,T5 | viewerToolbarModel capabilities/items → toolbar/engines | Consistent; T4 appends `personalizeDock` to T1 file sequentially. |
| T1 → T3,T4,T5 | UnifiedCadToolbar props → all viewers | Consistent; T5 reuses handlers for CAD. |
| T2 → T3,T4,T5 | escape helper + hook → engines | Consistent; hook signature kept for ModelViewer3D. |
| T3 → T4,T5,T6 | ThreeModelViewer props/helpers → call sites | Consistent; `showLayerSlicer`/`showTitleBadge` have no call sites, removal safe. |
| T4 → T6 | Personalize props → PersonalizeView | Consistent. |
| T5 → T7 | Quote toolbar → QA | Consistent; defect/compare stays panel. |
| T6 → T7 | call-site cleanup → QA | Consistent. |
| T7 | QA only | No file conflict. |

| Task | Self-consistency | Finding / ruling |
|---|---|---|
| T1 | tests vs model vs toolbar | Clean. |
| T2 | escape tests vs hook | Clean. |
| T3 | props vs helpers vs ambient | Clean; slicer default false on proxy, true on /quote — intentional. |
| T4 | dock helper vs engine work | Clean. |
| T5 | CAD capabilities vs existing handlers | Clean; no new unit test, browser QA in T7 covers integration. |
| T6 | props removal vs call sites | Clean; all 8 instances enumerated. |
| T7 | matrix vs 10 instances | Clean; Service showcase main+modal counted as 2. |

Ruling: T5/T6 have no new unit test because they are DOM/WebGL integration; T7 browser matrix is the gate. Cost if wrong: a regression only caught by human QA.

## Progress

- Task 1: implemented DONE_WITH_CONCERNS (no commits). Tests 3/3, lint clean, full 658/658. Concerns: CAD menu all-disabled until Tasks 3/4/5; plate is cycle; no focus trap. Review dispatched against snapshot diff.
- Task 1: complete (no commits, review Approved). Open finding parked: Esc collision with fullscreen -> Task 2 capture-phase must consume Esc when fullscreen; re-check with toolbar open. Minor parked: focus after tool run, active state surfacing, toolbar behavior tests, reasons type strictness.
- Task 2: implemented DONE (no commits). Tests 3/3, lint clean, full 661/661. Review dispatched; browser Esc priority deferred to Task 7.
- Task 2: complete (no commits, review Approved). Browser Esc interaction remains a Task 7 QA item.
- Task 3: implemented DONE (no commits). 4/4 new, 665/665 full, lint/build/check pass, browser smoke 390/1440. Review dispatched.
- Task 3: review Needs fixes (2 Important: native fullscreen class gate; toolbar/HUD wrap at narrow). Fix round 1/5 dispatched. Minors deferred: slicer first-enable no-op, slicer plane test, ortho target, bbox tilt comment, capture anchor, HUD duplicate Home until Task 6.
- Task 3: fix round 1/5 (2 addressed candidates: fullscreen gate, HUD/toolbar thresholds; browser 390/768/1440 one row). Scoped re-review dispatched.
- Task 3: complete (no commits, re-review clean). Minors deferred: duplicate HUD comment, zero slack at 390, designer preview HUD hidden <540 with no adjacent disclosure, ServiceShowcase duplicate overlay (Task 6), angle presets unreachable on current call sites (Task 6 capabilities).
- Task 4: implemented DONE (no commits). 2/2 target, 12/12 viewer, 667/667 full, lint/build/max-lines pass. Review dispatched.
- Task 4: review Needs fixes (Critical: off-state stale bbox clips after tilt; Important: default 50/min0 vs sibling 100/min1; Important: clipping math untested). Fix round 1/5 dispatched.
- Task 4: fix round 1/5 (off-state far constant, default 100/min1, slicePlaneConstant test, clipShadows; browser off+drag no clip). Scoped re-review dispatched.
- Task 4: complete (no commits, re-review clean). Deferred minors: 798/800 headroom; HUD truncation at ~664px; slicer-on bbox stale during drag (same as sibling).
- Task 3 follow-up: later re-review found same off-state slicer bug in ThreeModelViewer; fix dispatched before Task 5.
- Task 3 follow-up: fixed OFF clip plane to SLICE_PLANE_OFF/slicePlaneConstant + browser drag test; scoped re-review dispatched.
- Task 1 follow-up: portal fix for CAD popover clipping dispatched.
- Task 3 follow-up: re-review clean (OFF far plane, 9/9 focused). Minor deferred: stale comment at ThreeModelViewer:188; ON 100% plane precision note.
- Task 1 follow-up: portal popover implemented; browser 390/1440 all 6 rows reachable; re-review dispatched.
- Task 1 follow-up: re-review clean (portal). Minors deferred: right-clamp edge, tiny-viewport maxHeight; item-click path unverified; Quick-view dialog portal latent coupling.
- Ruling: Task 5 ownership extended to UnifiedCadToolbar.tsx to render a plate list (not a cycle) and remove the duplicate plate dock. Why: avoid two plate controls and keep direct selection. Cost if wrong: slightly larger toolbar change.
- Task 5: implemented DONE_WITH_CONCERNS (no commits). lint/build/max-lines pass, 670/670, browser quote 390/1440. Concerns: 2-row toolbar 390, resize-with-open-menu pageerror, angles hidden <sm (design). Review dispatched.
- Task 5: review Needs fixes (Important: positional plate ids -> empty viewport; Important: resize popover contains(window) TypeError; comment/one-row). Ruling: angles hidden <sm is shared-toolbar design, no override. Fix round 1/5 dispatched.
- Task 5: fix round 1/5 (real plate id mapping, Node guard, truthful comment; browser ids 1/3 and resize). Re-review dispatched.
- Task 5: complete (no commits, re-review clean). Minors deferred: stale activePlateIndex clamp shows Tất cả, single-plate row no-op, dead plateMetaText/comment drift.
- Task 6: implemented DONE (no commits). lint + 670/670 + grep clean. Concerns: Home lost visible proxy disclosure; Personalize HUD uses real product name over generic geometry. Review dispatched.
- Task 6: review Needs fixes (Important: Home lost visible proxy disclosure; Minors: Service showcase overlay hint, modal caption, dead titleVi, doc size drift). Fix round 1/5 dispatched.
- Task 6: fix round 1/5 (Home footer disclosure, Service showcase hint removed/caption, size claim corrected). Re-review dispatched.
- Task 6: complete (no commits, re-review clean). Minors deferred: dead HERO_CHASSIS fields; ambient autoRotate default needs Task 7 check.
- Task 7 QA: FAIL (Important: angle presets missing on 5/7 review surfaces; minors: 390 wrap, HUD hidden <540, pre-existing measure warning, plate labels positional, generic disabled reason). Gates all pass, 30/30 combos.
- Fix for angle parity: add "Góc nhìn" section inside CAD popover (always when onSelectAngle). Task 7 re-run after.
- Angle parity fix implemented (menu "Góc nhìn", PDP 664 browser verified). Re-review dispatched; Task 7 re-run after.
- Angle parity fix: re-review clean. New finding: portal to body invisible in native fullscreen; quick fix dispatched (portal to fullscreenElement first). Task 7 re-run after.
- Fullscreen portal fix implemented (portal to fullscreenElement, menu closes on fullscreenchange). Re-review + Task 7 re-run.
- Fullscreen portal fix: re-review clean. Task 7 QA re-run dispatched (angle parity + fullscreen menu + gates + spot matrix).
- Task 7 QA re-run: FAIL (Important new F7: modal-hosted popover click below panel closes modal; angle parity 125/125 pass; fullscreen menu 24/24; gates pass). Fix dispatched: stopPropagation on popover wrapper. QA re-run after.
- Modal popover fix implemented (stopPropagation; Quick view 1440/390 stays open, backdrop still closes). Re-review + QA re-run.
- Modal popover fix: re-review clean. Final QA re-run dispatched (modal tool clicks + spot matrix + gates).
- Task 7: QA PASS (gates rc0, 30/30 matrix, 125/125 angles, 24/24 fullscreen menu, 45/45 modal clicks; minors F2-F6 remain). Final whole-branch review dispatched.
- Final review: With fixes. 6 Important: toggle aria/visual, focus on open, instance-scoped fullscreen, 390 banner overlap, Designer disclosure, plate real ids. One fix wave dispatched (plus trivial minors). Scoped re-review after.
- Final fix wave applied (6 Important + 4 minors). lint/test/check/max-lines pass. Scoped re-review dispatched.
- Final fix wave: re-review clean (6/6 addressed, 0 new Important; 2 low edge observations). Final QA spot-check dispatched.
