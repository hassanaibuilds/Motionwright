/** The page with both films. It knows only "A" and "B". */
export const page = (title) => `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width" />
<title>A or B</title>
<style>
  body { font: 16px/1.5 system-ui; margin: 32px auto; max-width: 1200px; padding: 0 24px; background: #15171c; color: #f2f2f2 }
  main { display: grid; grid-template-columns: 1fr 1fr; gap: 24px }
  video { width: 100%; max-height: 70vh; background: #000 }
  fieldset { border: 0; padding: 0; margin: 24px 0; display: flex; gap: 24px }
  textarea { width: 100%; font: inherit; box-sizing: border-box }
  button { font: inherit; padding: 8px 20px; margin-top: 12px }
</style>
<h1>${title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</h1>
<p>Watch both to the end. Then choose, and say why in a sentence. Open the key only after that.</p>
<main>
  <section><h2>A</h2><video src="A.mp4" controls preload="auto" aria-label="Film A"></video></section>
  <section><h2>B</h2><video src="B.mp4" controls preload="auto" aria-label="Film B"></video></section>
</main>
<form>
  <fieldset>
    <legend>Which one is better?</legend>
    <label><input type="radio" name="pick" value="A" required /> A</label>
    <label><input type="radio" name="pick" value="B" /> B</label>
    <label><input type="radio" name="pick" value="none" /> No difference</label>
  </fieldset>
  <label>Why? <textarea name="why" rows="2" required></textarea></label>
  <button>Save my choice</button>
</form>
<script>
  document.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault()
    const answer = { ...Object.fromEntries(new FormData(e.target)), at: new Date().toISOString() }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(answer, null, 2)], { type: 'application/json' }))
    a.download = 'choice.json'
    a.click()
  })
</script>
</html>
`
