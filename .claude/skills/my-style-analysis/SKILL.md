---
name: my-style-analysis
description: Personal color and style analysis from one selfie - undertone, color season, best and worst colors, outfits, haircuts for face shape, and a visual board. Use when the user attaches a photo of themselves and asks what colors, clothes or hairstyle suit them, or asks for their color analysis.
---

# My style analysis

1. **Check the photo.** Need one clear, front-facing face. Note anything that limits the read: warm indoor light, a filter, heavy makeup, a hat, glasses glare, hidden hairline. If it is unusable, ask for one in daylight near a window with no filter. If it is merely imperfect, continue and lower the confidence. No photo: ask for one, never invent an analysis.
2. **Read the coloring** from skin, hair and eyes together: undertone (warm / cool / neutral / olive), depth, clarity, contrast. Correct for the light using something neutral in frame (white wall, paper, eye whites). Pick one of the 12 seasons plus a runner-up. Give High / Medium / Low confidence. Skin depth does not decide undertone. Hex values are recommendations, not measurements.
3. **Read face and hair:** proportions, jaw, forehead, hair texture, density and hairline as visible. Face shape confidence is Medium at most. Do not guess gender, ethnicity, age or health; if the style direction is unclear, ask or offer a mix.
4. **Recommend:** 10 best colors, 4 neutrals, 4 colors to keep away from the face, gold / silver, 5 outfits built only from those colors, and 3 haircuts with why each suits them and exactly what to tell the barber or stylist. Add facial hair or glasses advice only if relevant, makeup only if asked.
5. **Make the board.** Write the JSON described at the top of `scripts/make_board.py` to the scratchpad, then run
   `python3 scripts/make_board.py data.json out_dir [photo]`. Look at the PNG, fix problems, then send it to the user.
6. **Reply** with a short summary: season and confidence, top 5 colors, what to avoid, the best haircut, and what would make the read more certain.

Rules: be kind and specific; never score attractiveness or suggest changing or lightening skin. The photo and results stay in the scratchpad: never commit, publish or upload them. Do not alter the person's photo.
