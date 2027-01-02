# Design direction — Chris's inspiration and ideas

**This doc belongs to Chris.** Only Chris adds direction here. Agents may record what he says, in his words, dated, but never add their own ideas, tighten his wording, or turn an idea into a decision. An idea here is open until he says otherwise.

How it relates to the rest:
- `docs/design-system.md` is the system agents build and maintain (tokens, components, patterns). It should follow this doc, not the other way round.
- `CLAUDE.md` holds working rules for agents in this repo.

---

## Where it stands (2026-12-25)
> "we are back to square 1."

Every rebuild version is rejected: "these all suck. kill them all." What Chris said along the way, collected in his words. Dated entries below hold the rest.

**Liked**
- The old home page: "i liked the old home page better", "i liked old scramble, name, i want maia showcase (can embellish more though) and quote at top"
- "i like the wave sunset background"
- "i like the fullscreen feel and header removal in 305"
- "i think the scroll down is cleanest flow"
- "keep the spirit of it and especially the network/project page", "make project network better spaced out"
- "i do kinda like the circuit board feel" (saved for some other thing)

**Disliked**
- "its kinda stale and too ai-y" (the home page in November)
- "i dont like any of the 3d graphics stuff"
- The navbar: "remove the whole navbar system". The about page: "remove about page completely"
- Sideways panning (303) and quiet text links (304): "i dont like 303 or 304"
- The project network inside the scroll: "it doesn't really mesh well with the project network"

**Wanted**
- "this is also an art project and actually primarily one"
- Ocean cycles: "everything is cyclical or periodic. think tides, waves, seasons, rotations"
- Work as swells: "7d till crash", thickness by commits
- Colors that "track the day and the sun", not just light and dark
- Two modes: the network graph, and another view that "integrates better with the ocean and waves"
- "Pay a lot of attention to the transitions as well as cohesion and theming"
- Built on shadcn, shown locally for approval before it replaces the live site

---

## Ideas

### Ocean cycles (2026-11-26)
> "theming the page around the cycles of the ocean. so everything is cyclical or periodic. think tides, waves, seasons, rotations, etc."

Status: open idea. Not yet decided how or whether it shapes the rebuild.

### It's an art project first (2026-11-26)
> "this is also an art project and actually primarily one."

Removed the principle "no gratuitous particle effects or canvas noise". The background effects (canvas mesh, starfield, cursor trail) are wanted, not noise.

### Swell lines from work (2026-11-26)
> "maybe can make each currently working project a wave or something that is moving in to crash on the shore after it has been 24 hrs. swell lines im making by working and they crash 24 hrs later."

Status: idea, proposed for the home page's ocean background.

### Home page feedback on the rebuild (2026-11-26)
> "i liked the old home page better. but i like the wave sunset background. ... i liked old scramble, name, i want maia showcase (can embellish more though) and quote at top"

### About page (2026-11-26)
> "remove about page completely"

### Two modes for projects, round-2 feedback (2026-11-28)
> "i like the fullscreen feel and header removal in 305. i think the scroll down is cleanest flow But it doesn't really mesh well with the project network. So I actually want to have 2 modes, I think, of like seeing things as a project network graph, and then instead we can have a different way of viewing my projects which integrates better with the ocean and waves and that whole theming. i dont like 303 or 304. Maybe one of them could be like going under the sea, and then one of them is like the elaboration of the waves."

(305 = full-screen one-page variant; 301 = scroll from shore out to sea; 303 = pan the horizon sideways; 304 = quiet text links.)

### Day-cycle theme (2026-11-28)
> "maybe like the theme to not just be light and dark, but to have it like be a continuous cycling of colors and theme that track the day and the sun and whatever is in there. Like some of the features in the actual platform track the time of day."

### Swells: 7 days, sized by commits (2026-11-28)
> "make the waves 7d till crash and make each wave a commit or if thats too much like 1-10 commits and that varies by thickness"

### Rejected versions (2026-12-25)
> "clean up the r3 on mi casa. i dont like that version. close it"

(r3 = "One sea", branch wt/r3-onesea.)

> "i dont like seafloor. kill it"

(Seafloor + cables, branch wt/r2-seafloor.)

> "kill 5311 i dont like"

(5311 = Abyss, branch wt/r2-abyss.)

> "i dont like any of the 3d graphics stuff. remove those ones. 5312 kill. 5315 kill"

(5312 = Swell trains, branch wt/r2-swells. 5315 = Night sea, branch wt/r2-night.)

> "these all suck. kill them all."

(The last four: Tide almanac, wt/r2-almanac; and round 1's Shore to sea, Ride a swell in and One page, ck/bi-nav-v1, v2 and v5. Every rebuild version so far is rejected.)

### Swell lines again (2026-12-26)
> "Then I do miss the Swell Lines design. Could you make three versions that are different enough?"

Three were built: A Horizon (wt/swell-horizon), B Chart (wt/swell-chart), C Ridgelines (wt/swell-ridges).

> "i like B lets use that as a base. kill the others."

Status: B, the chart of the water off Ocean Beach (wt/swell-chart), is the base. A and C are rejected.

> "we should allow my company repo pushes, just have it say MAIA but no other identifying info"

> "then lets have it so that instead of projects being a separate page, have a cool like little indicator of something to click that then zooms reorganizes the swell lines into the project web in a really cool animation kinda way."

On the zoom, once it was built: "looks good!" And then:

> "Make the miniature map even smaller and put it on the map near my home in the Outer Sunset. Try to do it geographically accurate. ..."

(His cross streets are left out here. This repo is public.)

> "We need a better way to zoom back out. I think something like a scroll effect or a pinch effect would be cool to zoom back out. For the MAIA card, we should instead have it like a location at my office in the Mission as something you can click, and then it will open up into the full card. Otherwise, it's a point on a map with a line, and then just a small line with text above it that says "My Company." You can click it to get the full card, expanding from the network."

> "Since the swell lines indicate the projects we're working on, I want you to remake the currently building into the map, integrated thematically with that. That's good for now"

On that version (2026-12-26):

> "have the waves slowly move in automatcially. the curretnly biulding looks not great. remove it compeltely cuz swell replaces. have the waves go into the bay a little more. make the map and seafloor more accurate to real world if not arlday. maek proj network smaller and more on my house: ... remove header. move my name and quote on land. make it not flash when hovering a swell line"

(His address is left out here. This repo is public.)

> "And have the waves actually track real swell I guess the individual waves and stuff don't need to be tracking this well because those are my commits, but the direction should be there. It should have a tide and real surf height tracker for Ocean Beach and the other spots that you can see on the map directly"

> "Instead of having it a scroll page, make it a real map with some bounds where you drag around to look around It can just be slightly bigger than this but then you can place the bottom compoetns mroe thoughtfully"

The first draft of that map had north at the top:

> "i liked the old map orientation"

So west is at the top again, and the swell comes down the page.

> "are the faralons on the map?"

They were not, and he had them added.

On private repos, which had no names on the swells: "Show the names". The ones he chose are in `src/lib/named.ts`.

### Copy (2026-12-26)
> "rewrite all the copy. i hate this claudespeak like "Made-up songs, real rules. My own library stays private." Also, why would anyone need to know this? And I actually do want to share some of my songs"

### Light mode (2026-12-26)
> "after web is done. rebuild light mode"

### The map, next round (2026-12-29)
> "make name bigger so its more focal, remove the timeline thing and isntead have more of like a map legend fo rwhat the site is. the stesms on the land is duplicatous of the footer, remove it. make all the quotes fit better and change stylijng to be more map like font and quote style. add a location for my education in berkeley. find my resume"

> "add light topo lines to the map too"

On the first version of all that:
> "It's pretty laggy and not smooth when things first render."

> "I think the name is a little bit too big now, and I don't like the legend at all. The styling is not great. I want it to be a lot more subtle, mokey, and maybe out of the way. I don't want it to be at the top left where someone first looks."

> "I don't like the font of the quotes. Give me a few versions of that to preview, and then I can choose. Rename the landmarks for my school and my company. Maybe I feel like I should call it something else or make those a little bit nicer components too"

On the landmarks redrawn with their real names, a logo and a bell tower for markers, and a book face:
> "I don't like the font. I liked the old kind of dot with a line kind of thing. Keep those two, but maybe keep the logo somehow. I like the subtitle"

On the Berkeley card, which had a maze from the lab he worked in:
> "I don't think we should focus on the research I did because it was so early on and small. So let's remove the game, remake the component, just maybe have the notable classes. I think maybe the coolest project I did, and maybe we can showcase this, was the RISC-V processor I designed in my integrated circuits class."

On the topo lines:
> "Make the turbo lines a little fainter and then don't blur them out from the other text that's overlaying"

On four new fonts for the quotes (Marcellus, National Park, Architects Daughter, Barlow Condensed), after Libre Caslon:
> "i dont like any fonts. put back to what i had originally"

On the Berkeley card with the processor sorting (2027-01-01):
> "Remove the with a partner. That looks good. Maybe it can diagram my actual processor."

On the diagram:
> "That is replacing the sorting animation, right?"

### Legend, quotes and the water (2027-01-01)
> "Move the legend to the top left."

> "How else can we make the quotes be more readable over the topo lines?"

> "add a feature where when you tap in the ocean, right, I think the current behavior is that there's like the location, and as the waves pass it, it shows what commit it is. But let's add a little like buoy indicator that's what's being displayed when the waves pass it. It should just be really small. It doesn't actually need to look like a buoy, and it should be on theme."

On the quotes in brighter, heavier type, with the contours running on behind them:
> "quotes look good, and add a feature where if you tap the quotes, they will shuffle to the next one, and then also display like a small kind of low-key description that just says like, these are my hand-picked favorite quotes."

> "For the text that says handpicked favorite quotes, it should be hidden until someone taps it."

> "have my handpicked quotes text fade out after 5 seconds."

On the land around San Francisco:
> "All the locations and text in the SF section of the map is a bit crowded. Can you give me a few other options for placement?"

On three of them, for A, with the Ocean Beach report out on the water:
> "Do A."

### Lightning Cloud, and a design system (2027-01-01)
> "I want to redo the lightning animation so that it more fits the actual thing."

> "I think the project cards need some more standardization in terms of styling. The older ones definitely have like a different feel to the newer ones. I kind of like both, so I'm not sure exactly what I'm looking for here, but let's try to at least be consistent with like a design system. Maybe we even need to make a more clear design system for the website. Yeah, actually, let's do that"

On which cards get more:
> "Let's give Agent Console and Spotify macro a little more highlight styling special for each of those."

On what he likes about the older cards and the newer ones, and on every card leading with a live demo and its one-sentence caption, then closing with the same small row of tech, year and links:
> "I like how custom and nicely animated and smooth the new ones are, and from the old ones I kind of like just the clear-ish like coloring slash like future glass kind of buttons, but we should probably update all the old ones too. I like your lean."

On the first version of all the cards rebuilt that way (dictated):
> "I don't like the new Flux Gauntlet. Keep the old one. For the keyboard, just have it type out a little faster for Corn. I don't even use my keyboard anymore. Like, quote, I don't even use my keyboard anymore. Sad face. Quote. Colon. Open parenthesis. And then actually, let's make it say quote, but I mostly dictate these days :( end quote. And then for the kind of slider and like different parts, I don't like the new design, kind of buttons / like things inside of the project components, kind of like the old ones where it's like not as like 3D erased or something. 3D or raised."

> "Let's also make Parley a little simpler, the showcase component. Keep the actual Claude Code status line, but we don't need as much like the 3 options or anything, just like a quick OK computer, speaking, send it, etc. like one loop."

On what the keyboard types, after seeing that line follow two others (dictated):
> "For the corn, remove the other parts of the typing. It should just do the one that I said, not house it or get whatever."

On the Parley card's title:
> "Instead of the title being Talking to Claude Code, it should say Hands-free Claude Code while I do my laundry."

On the keyboard and on Parley's dictated message:
> "add my special like outer column keys to the corn."

> "In Parley, for the dictated message, change it to, quote, "Why do you keep asking me? Just do what you think is best. Merge." Quote."

On the small projects. He kept Propeller Scrape, Tech Digest, Cal Sync, Secret Gate and Pane Skill:
> "Let's not include in small projects the ones that I kind of abandoned and never actually did anything with. Like song sorter and moment player."

On the lists of languages and tools:
> "Also, let's remove all the kind of like resume tags of like what language, etc. from all the cards."

On the connections between projects:
> "I think that we can have better ones. Some of them are kind of silly and arbitrary. I want a little bit more good ones maybe, but it is an artsy thing. So I'm not sure how much we actually want to change that would affect the look of the design."

### A loading screen (2027-01-01)
> "Also build like a loading state, because now the site's pretty heavy for like to preload things. That's kind of cool, because currently it kind of sometimes half loads parts of it, and like the commit waves don't come immediately. Maybe we can have something like a zoomed in ocean waves kind of, and then it zooms out to the main page after it loads. I guess I still want maybe I can still have like C2K there somewhere. Anyways, give me an option for that."

Four versions followed: swells with C2K floating on them, a sea of type, C2K in the sand, and one line that writes C2K and becomes the coast.
> "I don't know if I like the loading screen. Give me another couple of versions that are different takes. And like another alternative that's completely up to Claude."

> "For the loading screen, let's do one more option and get rid of the rest. That is just like a full page descramble, where as each component loads, it descrambles, so it's actually kind of loading in."

### Circuit-board feel (2026-11-26)
> "i do kinda like the circuit board feel tho. maybe log that for later for some other thing"

About the shadcn rebuild's projects map: orthogonal traces, parallel lanes, glowing packets flowing along routes. Status: saved for later, for some other thing. Not tied to this page.

---

## Earlier direction (from previous work, carried over from CLAUDE.md)

### Concept
"System monitor for my life": c2k.page is the public observability layer for a developer's digital life. Projects, tools, workflow, all surfaced like a well-designed dashboard.

First impression: "This person builds cool stuff."

### Visual references
- **rauno.me**: text scramble/decode animations (characters cycling through random glyphs before resolving)
- **zenorocha.com**: minimal but colorful accents, sliding tab highlight on nav
- **railway.app**: clean dev tool aesthetic with soul
- **Charm (charm.sh)**: buttery smooth text rendering energy
- **Linear/Cursor/Claude Code**: modern app feel, not a "website"

Dashboard-specific:
- **SpaceX Dragon UI**: purpose-driven, no decorative elements, monospace chrome
- **NASA Open MCT**: real mission telemetry dashboards, data flow visualization
- **Mini Metro / Mini Motorways**: clean transit-map node routing, line labeling
- **Elite Dangerous galaxy map**: spatial node layout with connection lines, ambient glow
- **Grafana dark dashboards**: node graphs with edge highlighting on hover
- **Linear**: staggered grid animations, snappy easing curves
- **Vercel status dots**: semantic states (not just colors, but meaning)

### Not this
- Sterile/boring (leerob, brianlovin style)
- Terminal cosplay (green-on-black cliché)
- Brutalist
- Movie sci-fi HUDs with no real data behind them
- Neon/cyberpunk overkill: glow should be subtle, not blinding
- Static layouts pretending to be dashboards
- "Stale and too AI-y" (2026-11-26, about the home page)

### Color
Sunset gradient: purple into orange. Dark background with gradient accents. Purple primary, orange warm complement.

### Motion
Prefer decode/scramble over generic fades. Transitions should feel like data resolving, not sliding around.

### Projects
Every project gets its own custom interactive component, not a boring article page. Projects feel natively embedded, reactive and alive; expanding stays inline, not navigating away.

"Real, not decorative": every element reflects actual state or meaningful relationships.
