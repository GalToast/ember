# Slowburn batch-1 FINAL packet (decision-ready, NO staging)

Base: branch headless/slowburn-final-20261224 @ origin/master e49b071. Fred GO NOT given; nothing staged/merged/pushed/rendered/deleted.
Supervisor fix-forward 2026-12-24 21:38 CST: headless lane acked then provider-hung x3 attempts; data below script-verified by supervisor.

## Counts
- Cards: 20; frame PNG found on disk: 20/20; missing: 0
- Already staged in master docs/art-registry.json: 0/20 (registry totals: cards 1820, staged 1137; slowburn staged in master = 0)
- Net-new if GO: 20
- Deck adult flag on master: slowburn adult=False (deck-level; cards carry no adult field). NOTE: branch slowburn/adult-stage67-20261224 (8918395) sets adult=true + 67 keepers, NOT in master. Adult-flag call is Fred's and gates how these frames may ship (public PWA vs sideload).

## Per-card verification
| Card | Seed | Frame PNG (bytes) | Staged in master? | Note |
|---|---|---|---|---|
| slowburn-028 | 10654 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-028_s10654_00001_.png (528029) | no | KEEP clean couple |
| slowburn-036 | 10670 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-036_s10670_00001_.png (438565) | no | KEEP silhouette |
| slowburn-046 | 10690 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-046_s10690_00001_.png (468145) | no | either KEEP |
| slowburn-048 | 10694 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-048_s10694_00001_.png (717792) | no | either KEEP |
| slowburn-049 | 10696 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-049_s10696_00001_.png (596551) | no | either KEEP |
| slowburn-053 | 10704 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-053_s10704_00001_.png (563254) | no | both faceless-borderline, OK ruling 3a |
| slowburn-068 | 10734 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-068_s10734_00001_.png (502838) | no | either KEEP |
| slowburn-071 | 10740 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-071_s10740_00001_.png (517096) | no | KEEP |
| slowburn-072 | 10742 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-072_s10742_00001_.png (624888) | no | KEEP |
| slowburn-073 | 10744 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-073_s10744_00001_.png (465470) | no | KEEP |
| slowburn-077 | 10752 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-077_s10752_00001_.png (428057) | no | both faceless-borderline, OK 3a |
| slowburn-078 | 10755 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-078_s10755_00001_.png (563252) | no | KEEP faces-visible |
| slowburn-081 | 10760 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-081_s10760_00001_.png (425628) | no | both faceless-borderline, OK 3a |
| slowburn-082 | 10763 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-082_s10763_00001_.png (560182) | no | KEEP |
| slowburn-083 | 10765 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-083_s10765_00001_.png (624523) | no | KEEP face-visible |
| slowburn-092 | 10783 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-092_s10783_00001_.png (385534) | no | KEEP doorway couple |
| slowburn-093 | 10784 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-093_s10784_00001_.png (452788) | no | both faceless-borderline, OK 3a |
| slowburn-094 | 10786 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-094_s10786_00001_.png (544653) | no | both faceless-borderline, OK 3a |
| slowburn-095 | 10788 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-095_s10788_00001_.png (561445) | no | either KEEP, prefer 10788 |
| slowburn-099 | 10796 | C:\tmp\anima-test\ComfyUI-master\output\batch7_slowburn-099_s10796_00001_.png (594543) | no | either KEEP |

Faceless policy: ruling 3a (faceless crops acceptable) covers borderline rows; objective defects excluded (019 cyan-glow, 038 third person -> re-render queue, not in batch 1).

## Gated staging sequence (only after Fred says 'stage batch 1')
1. Re-diff 20 ids vs then-current origin/master registry; skip any already staged.
2. Resolve adult-flag call (above) before seeding.
3. Seed art (webp regen from the PNGs above via scripts/seed-art.mjs path), update docs/art-registry.json.
4. Gates: counts check, corpus check, status check, npm run check, build, card-fit + adult-art journeys.
5. Receipt with registry delta (expect +20 slowburn, staged 1137->1157 if no other landing intervenes).

## Separate decisions (not batch 1)
- Batch 2: remaining 78 slowburn, sheet-level KEEP only; recommend native-crop verification before staging.
- Re-render: slowburn-019, slowburn-038.
- Staged-veto replacements: afterdark-130/073, inferno-117/134 (verify 073<->134 swap first).
- 67 non-explicit keepers on slowburn/adult-stage67-20261224: GO + adult-flag call.

## GO question
Fred: stage batch 1 (20 cards, frames verified 20/20, net-new 20) after adult-flag call? Safe default: do nothing.
