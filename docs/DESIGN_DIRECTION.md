# GENESIS visual direction

## Current priority: compact reference fidelity

The latest user supplied both the CretaX reference and a screenshot of our loose homepage, explicitly rejected the excessive whitespace and requested at least 90% reference fidelity with useful information. This supersedes the open-field layout below. Current implementation uses a bounded four-zone research console, smaller type and gaps, selective thin rules and title tabs, actual sequence completeness/provenance, per-algorithm latest database jobs and a real 100 bp GC profile. Keep the center DNA free of labels and controls, rotating by default. Do not assign a fabricated similarity percentage. Current comparison is compact-review.html; past directions below are historical context.

## Latest approved homepage revision

The user reviewed the previous pass and correctly noted that two large rectangular surfaces still read as cards, while the lighting was too weak to perceive. After a read-only audit, the user explicitly approved a new homepage-only composition. This supersedes the four-column homepage sketch below; the archive/laboratory direction remains unchanged.

Current homepage: a continuous lit environment, introductory text at upper left, fossil photograph at lower left, a broad independent molecular field in the center, sample readout on the right and composition below it at a different height. No large background planes around fossil or sample content. The photograph itself retains its attribution and full-image viewer; its homepage presentation uses CSS desaturation and feathered edges, disclosed in the photo tooltip.

Make the lighting visibly different: cool upper-left illumination, a dark central pocket and local silver/amber/sage molecular glow. Avoid replacing deleted cards with large gradient rectangles. Borders remain only where controls need an affordance. The DNA canvas stays transparent, so it does not hide the environment behind an opaque render rectangle.

Implementation is scoped to Core.tsx, observatory.css and the homepage-only DNA component. Shared shell/workspace/archive styles are unchanged in this revision. See home-review.html for same-target-viewport before/after screenshots and the supplied reference. Visual acceptance remains with the user.

## Previous design context

The supplied IMG_8353 reference remains the visual anchor: a fine silver molecular form, charcoal surroundings, restrained amber/green segments and contextual scientific information. The latest user request explicitly rejects repeated framed cards. Retain the scientific atmosphere while reducing the repetition of rectangles, title strips, serial numbers and decorative labels.

Palette: obsidian #090e12, slate #182229, silver #d8dfdf, bone #b5ab96, sage #9eb6ab, amber #bb9168. Warm accents belong to fossil evidence; sage belongs to sequence interactions. No additional highlight palette.

Type: Segoe UI / Microsoft YaHei for interface and Chinese text; Georgia for Latin scientific names in the archive; Consolas only for actual sequence data, accessions and numeric readouts. Avoid decorative microtext and all-caps labels above every section.

Home: one continuous molecular field; quiet asymmetrical information columns, generous separation and selective single rules. DNA owns the attention. Photo, sequence and method are supporting evidence, not equally weighted cards. Preserve true sample values and explicit schematic disclosure.

Archive: generous image-and-text records, alternating alignment, no surrounding card chrome. Species names and photographs establish the hierarchy. Evidence details and attribution remain functional.

Labs: clear input workspace plus a narrow method column. Distinguish editable fields from page sections; keep borders for controls, errors, sequence alignment and tables when useful. Results are figures in a research document, not nested panels.

Sketch:

    brand                         navigation / active underline
    ----------------------------------------------------------
    entry     fossil / image       DNA field        sample
    methods   sequence             annotations      composition
    links                          controls         evidence

    archive:       large photo         name / period / evidence
                   name / evidence     large photo

Reviewed against the reference: keep dark technical density on the homepage, but do not copy fictional dinosaur DNA, embryo metrics or invented specimen records. The archive may be calmer than the reference because it serves browsing, not simultaneous instrument monitoring.

External guidance reviewed: Anthropic's frontend-design SKILL.md, https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md. Found through skills.sh and verified against the official repository; read as design guidance, without installing a global tool or running remote code. Supplied reference and user instructions take precedence. No new runtime dependencies.

Validation: desktop 1440×900 and mobile 390×844 screenshots; actual navigation, sample selection, DNA controls, image modal, archive search and laboratory execution. Report visual differences honestly.
