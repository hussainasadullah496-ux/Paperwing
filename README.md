<p align="center">
  <img src="docs/flight.svg" width="100%" alt="Paperwing — Your draft, in your voice. An orange paper crane glides over a sunrise." />
</p>

<p align="center">
  <a href="#try-it">Try it</a> &nbsp; · &nbsp;
  <a href="#choose-an-editor">Choose an editor</a> &nbsp; · &nbsp;
  <a href="#follow-an-edit">Follow an edit</a> &nbsp; · &nbsp;
  <a href="#development">Development</a>
</p>

**Paperwing** is a browser-based English editor for writers who want to see what changed. Put a draft beside its revision, inspect a sentence, and undo any change that loses your meaning.

> **Draft** &nbsp; We conducted an evaluation of the system.
>
> **Revision** &nbsp; We evaluated the system.

The second sentence keeps the same subject, action and tense. Paperwing can make that edit on your device, without a model download or an API key.

## Try it

From the repository root, run this command with Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [localhost:8000](http://localhost:8000), select **Try sample**, then **Humanize**. Open **Show edits** to undo one change. Use **Writing insights** to see which suggestions passed review.

| Bring your draft | Shape the revision | Keep control |
| --- | --- | --- |
| Paste text or import TXT, Markdown, DOCX or a text-based PDF | Pick Natural, Professional, Casual or Academic | Select a phrase and choose **Keep wording** |
| Up to 10,000 words and 120,000 characters | Choose Light, Balanced or Deep | Compare paragraphs and download plain text |

### Make it sound like you

Open **My voice** and paste 20–1,000 words of your own prose, or set your preferences directly. Paperwing looks for sentence rhythm, contractions, spelling and word choice. Edit the result yourself and reopen **My voice** to choose which patterns to keep for the next draft.

## Choose an editor

| Mode | Setup | Where the text goes |
| --- | --- | --- |
| Local rules | Start typing | Your browser |
| Qwen 2.5 1.5B Instruct | **AI model → On device · Qwen** · download or import the 1.12 GB GGUF file | Your browser |
| External API | **AI model → API** · Gemini, OpenAI, OpenRouter or a compatible endpoint | Selected passages go to the provider after confirmation |

**Focused** selects up to three priority passages. **Full** reviews every eligible passage. Local rules cover the whole draft in either mode.

<details>
<summary><strong>Keys, privacy and local history</strong></summary>

- API keys stay in tab memory until disconnect or reload. Use a restricted key on a trusted device. Keep credentials out of commits, issues and screenshots.
- **Test connection** sends a short message. Review the destination and passages before sending a draft. Provider charges and retention policies apply. Protected wording stays verbatim but can still be transmitted.
- Custom endpoints need HTTPS, browser access through CORS, Bearer authentication and OpenAI-compatible Chat Completions.
- The writing sample stays in the tab. Models receive style directions. Saved preferences are optional.
- History can store up to 15 revisions locally. Disable it under **Rewrite settings** and clear existing entries separately in **History**.

</details>

## Follow an edit

1. **Read** — Identify prose, headings, references, repeated terms and protected passages.
2. **Revise** — Generate sentence alternatives using local rules and the selected model.
3. **Check** — Compare proposals with the source for changed quantities, names, negation and uncertainty. Keep the original when no suitable revision survives.

These checks can miss changes in meaning. Review the final text, especially technical claims and citations.

## Development

The static app runs directly from [dist](dist). No package installation or build step is required. Run the checks with Node.js 24 from the repository root.

```sh
node --test *.test.mjs
node quality.mjs
node semantic.mjs
```

The API tests simulate provider responses. Run `node benchmark.mjs` for editing examples across tones and `node performance.mjs` for local CPU measurements.

| Start here | Responsibility |
| --- | --- |
| [app.js](dist/app.js) · [worker.js](dist/worker.js) | Interface, progress and background processing |
| [revision.js](dist/revision.js) · [voice.js](dist/voice.js) | Candidate selection and writing preferences |
| [meaning.js](dist/meaning.js) · [claims.js](dist/claims.js) | Semantic checks and factual comparisons |
| [qwen.js](dist/qwen.js) · [api.js](dist/api.js) | Optional inference and provider connections |

Third-party notices are included alongside the [bundled libraries](dist/vendor) and [fonts](dist/fonts). Model weights are downloaded separately.
