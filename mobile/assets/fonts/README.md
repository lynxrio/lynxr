# Desktop font assets on mobile

Local container conversions of the approved repository `fonts/` WOFF2 files.
SIL Open Font License 1.1 notice text is retained; mobile copies normalize line
endings and trailing whitespace. Archivo Black comes from the landing page's
`landing/fonts/` file and is used only for loud moments; the system font covers all
other interface text and Albert Sans is kept for the wordmark. Albert Sans is variable
100–900 with named weight instances; IBM Plex Mono has regular and semibold files.
No remote font service is introduced.

`LynxrBlock.ttf` is not a conversion: it is our own square alphabet, drawn for lynxr and
used for the names and buttons of creative mode. The pictures in `assets/block/` are
our own drawings too.

Conversion used `fontTools.ttLib.TTFont(source)`, `font.flavor = None`, then
`font.save(output)` with FontTools/Brotli. The embedded outlines, name records,
license and original Latin subset remain unchanged. Output/source hashes and
PostScript names are in `provenance.json`. Container metadata timestamps may vary
on regeneration; verify the resulting asset rather than assuming byte identity.

Loaded at startup through Expo's `useFonts`; no silent fallback on load error.
UI weight selection uses the variable font's named instances. Missing glyphs may
use the operating system's fallback. See the official
[Expo font guide](https://docs.expo.dev/develop/user-interface/fonts/) for native
font loading and variable-font behavior.
