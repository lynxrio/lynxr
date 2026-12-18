# Native interface comparisons

[Open the visual gallery](GALLERY.html)

Captured December 15, 2026. Images are original Simulator captures, using disposable local account/script fixtures and explicitly artificial media. Recorder images show Simulator capture unavailable. Before: accepted build-15 source `f615aaec`; final small/large captures: polish source `2f0d941a`. Medium captures also include the implementation walkthrough before the final player-lifetime refinement. See [verification and limits](VERIFICATION.md).

| Screen | Before · 390 × 844 | After · 390 × 844 | Small · 375 × 667 | Large · 440 × 956 |
| --- | --- | --- | --- | --- |
| Library | [Before](screenshots/before/01%20Library.png) | [After](screenshots/after-medium/01%20Library.png) | [Small](screenshots/after-small/01%20Library.png) | [Large](screenshots/after-large/01%20Library.png) |
| Script | [Before](screenshots/before/02%20Script.png) | [After](screenshots/after-medium/02%20Script.png) | [Small](screenshots/after-small/02%20Script.png) | [Large](screenshots/after-large/02%20Script.png) |
| Shots | [Before](screenshots/before/03%20Shots.png) | [After](screenshots/after-medium/03%20Shots.png) | [Small](screenshots/after-small/03%20Shots.png) | [Large](screenshots/after-large/03%20Shots.png) |
| Recorder | [Before](screenshots/before/04%20Recorder.png) | [After](screenshots/after-medium/04%20Recorder.png) | [Small](screenshots/after-small/04%20Recorder.png) | [Large](screenshots/after-large/04%20Recorder.png) |
| Recorder controls | [Before](screenshots/before/05%20Recorder%20controls.png) | [After](screenshots/after-medium/05%20Recorder%20controls.png) | [Small](screenshots/after-small/05%20Recorder%20controls.png) | [Large](screenshots/after-large/05%20Recorder%20controls.png) |
| Projects | [Before](screenshots/before/06%20Projects.png) | [After](screenshots/after-medium/06%20Projects.png) | [Small](screenshots/after-small/06%20Projects.png) | [Large](screenshots/after-large/06%20Projects.png) |
| Create | [Before](screenshots/before/07%20Create.png) | [After](screenshots/after-medium/07%20Create.png) | [Small](screenshots/after-small/07%20Create.png) | [Large](screenshots/after-large/07%20Create.png) |
| Reference input (focused) | [Before](screenshots/before/08%20Create%20keyboard.png) | [After](screenshots/after-medium/08%20Create%20keyboard.png) | [Small](screenshots/after-small/08%20Create%20keyboard.png) | [Large](screenshots/after-large/08%20Create%20keyboard.png) |
| Create review | [Before](screenshots/before/09%20Create%20review.png) | [After](screenshots/after-medium/09%20Create%20review.png) | [Small](screenshots/after-small/09%20Create%20review.png) | [Large](screenshots/after-large/09%20Create%20review.png) |
| Campaigns | [Before](screenshots/before/10%20Campaigns.png) | [After](screenshots/after-medium/10%20Campaigns.png) | [Small](screenshots/after-small/10%20Campaigns.png) | [Large](screenshots/after-large/10%20Campaigns.png) |
| Settings | [Before](screenshots/before/11%20Settings.png) | [After](screenshots/after-medium/11%20Settings.png) | [Small](screenshots/after-small/11%20Settings.png) | [Large](screenshots/after-large/11%20Settings.png) |
| App information | [Before](screenshots/before/12%20App%20information.png) | [After](screenshots/after-medium/12%20App%20information.png) | [Small](screenshots/after-small/12%20App%20information.png) | [Large](screenshots/after-large/12%20App%20information.png) |
| Editor | [Before](screenshots/before/13%20Editor.png) | [After](screenshots/after-medium/13%20Editor.png) | [Small](screenshots/after-small/13%20Editor.png) | [Large](screenshots/after-large/13%20Editor.png) |
| Editor preview | [Before](screenshots/before/14%20Editor%20preview.png) | [After](screenshots/after-medium/14%20Editor%20preview.png) | [Small](screenshots/after-small/14%20Editor%20preview.png) | [Large](screenshots/after-large/14%20Editor%20preview.png) |
| Export | [Before](screenshots/before/15%20Export.png) | [After](screenshots/after-medium/15%20Export.png) | [Small](screenshots/after-small/15%20Export.png) | [Large](screenshots/after-large/15%20Export.png) |
| Finished export | [Before](screenshots/before/16%20Finished%20export.png) | [After](screenshots/after-medium/16%20Finished%20export.png) | [Small](screenshots/after-small/16%20Finished%20export.png) | [Large](screenshots/after-large/16%20Finished%20export.png) |
| Playback | [Before](screenshots/before/17%20Playback.png) | [After](screenshots/after-medium/17%20Playback.png) | [Small](screenshots/after-small/17%20Playback.png) | [Large](screenshots/after-large/17%20Playback.png) |
| Sharing | [Before](screenshots/before/18%20Sharing.png) | [After](screenshots/after-medium/18%20Sharing.png) | [Small](screenshots/after-small/18%20Sharing.png) | [Large](screenshots/after-large/18%20Sharing.png) |

Additional editor detail: [labeled trim controls](screenshots/after-medium/19%20Labeled%20trim%20controls.png), [optional captions](screenshots/after-medium/20%20Optional%20captions.png).

Screen sizes are logical points; PNGs retain original Simulator resolution. Scroll positions differ where the controls moved. The extra baseline project/recorder captures use the retained baseline app with the corrected walkthrough harness; earlier baseline screen captures are from the initial inspection.

The baseline and medium “09” images show rejection of a short test URL; the final small/large “09” images show the corrected valid-shape fixture at the consent-review stage. They are different states, not a like-for-like review comparison. No generation request was submitted.
