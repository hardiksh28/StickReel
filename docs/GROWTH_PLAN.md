# How to make StickReel go viral

The product markets itself: every free video carries "made with StickReel", and every quiz
link ends with "Make your own". The plan is to put as many StickReel videos in front of people
as possible, then let the watermark and watch links do the rest.

## The loop we're building

```
Creator makes a video ──► posts it (tag: "made with StickReel")
        ▲                              │
        │                              ▼
  "Make your own" button ◄── viewer sees it, taps a quiz link or searches the name
```

Every growth tactic below feeds one of these arrows.

## Week 1: seed the loop yourself (₹0)

1. **Start your own faceless channel as the showcase.** Post 2 Shorts a day on YouTube, Instagram
   and Josh/Moj, made only with StickReel. Use the templates: India explained (UPI, GST, SIP,
   Chandrayaan) and quizzes perform best. Pin a comment: "Made free with StickReel (link in bio)".
2. **Quiz links in WhatsApp groups.** Share interactive quiz links (India geography, solar system)
   in school, college and family groups. People forward quizzes. Every watch page ends with "Make your own".
3. **Show the build.** Post "I built a free AI stickman video maker" on X, LinkedIn and Instagram, with
   a 30-second screen recording: type a topic, then download the MP4. Indie-maker posts like this get shared.

## Week 2: launch moments (₹0)

| Where | What to post | Tip |
|---|---|---|
| Product Hunt | "StickReel: stickman explainer videos in your browser, free" | Launch Tuesday–Thursday, 12:01 am PT. Line up 20 people to comment in the first hour |
| Hacker News (Show HN) | Lead with the tech: on-device rendering (WebCodecs), on-device voice and Whisper, $0 server cost | Reply to every comment fast |
| Reddit | r/SideProject, r/InternetIsBeautiful, r/NewTubers, r/IndianStartups, r/Teachers | Read each sub's rules. Share a result video, not just a link |
| Peerlist, Indie Hackers, BetaList | Launch posts | Free and cheap traffic |
| Directories | There's an AI-tools directory, a free-tools directory and a no-code directory for nearly everything | Submit to 30+ in one afternoon. Each backlink helps SEO |

## Ongoing: creators do the marketing

1. **Creator programme.** DM 50 small faceless-channel creators (1k–50k subscribers) in finance, study and
   science niches. Offer free Week Passes for a month if they post 5 videos. Their audiences are exactly
   your users.
2. **Teachers.** Post in teacher groups on Facebook and Telegram with a ready-made class quiz link. Teachers
   share with other teachers.
3. **"Made with StickReel" gallery.** Feature the best user videos on the landing page (with permission).
   Being featured is a reason to tag you.
4. **Weekly trend videos.** When a topic trends (a budget, a launch, an exam result), post a StickReel
   explainer within hours. Being first wins.

## SEO (already built, now feed it)

- **Submit the sitemap.** Add the site to Google Search Console and Bing Webmaster Tools and submit
  `/sitemap.xml`. Use URL inspection on the 10 most important pages to get them indexed fast.
- **Get a real domain.** A custom domain (e.g. stickreel.app or stickreel.in) ranks and gets shared better
  than `*.vercel.app`. Update the domain in `web/scripts/build-seo.mjs` (`SITE_URL`) and `web/index.html`.
- **Add 10 templates a week.** Add entries to `TEMPLATES` in `web/scripts/seo-data.mjs`. Target "how X works",
  "X explained" and "X vs Y" topics, especially Indian ones (exams, schemes, apps), where competition is lowest.
- **One guide a week.** Answer a real creator question ("best length for Shorts", "how to write a hook").
- **Embed the product in content.** Each guide ends with a working example made in StickReel.
- **Backlinks.** Directory submissions, guest posts on creator blogs, and a free "stickman video template"
  pack shared on Gumroad (free), linking back.

## Product features that drive growth (next to build)

1. **Watch-page previews.** Generate a thumbnail per shared quiz so WhatsApp and X previews show the actual
   question, not a generic image.
2. **Leaderboard on quiz links.** "You beat 72% of players" gets screenshotted and shared.
3. **Templates from trending topics,** refreshed weekly in the studio.
4. **Referral bonus.** "Share your watch link with 3 friends who make a video, get a free Week Pass."
5. **Hindi-first marketing.** Hindi explainer channels are underserved. Make the Hindi templates and guide
   prominent and post in Hindi.

## What to measure (free tools)

- **Vercel Web Analytics:** visits, top pages, referrers (enable in the Vercel dashboard).
- **Google Search Console:** which searches find you; double down on pages getting impressions.
- **Simple funnel:** landing visit → script generated → MP4 exported → Week Pass bought. Fix the biggest
  drop first.

## A realistic first-month target

| Metric | Target |
|---|---|
| Videos posted on your own showcase channel | 50 |
| Directory and community launches | 30 |
| Indexed pages in Google | 50+ |
| Weekly active creators | 500 |
| Week Passes sold | 25 (covers a domain and then some) |

Going viral is a numbers game: the more StickReel videos exist in the world, the more people ask
"what made this?". Make it easy to answer.
