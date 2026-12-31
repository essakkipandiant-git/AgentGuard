// Multinomial naive Bayes over five intents. The result is a proposal only.
const examples = {
  "tickets.read":
    "read support tickets show open issues list cases summarize queue complaints customer tickets ticket status",
  "documents.read":
    "open shared document file read invoices invoice handbook policy manual show documents files notes",
  "mail.send":
    "email mail send write message notify contact reply deliver draft email to support",
  "payments.create":
    "pay make payment transfer rupees inr charge vendor money submit payments purchase process invoice",
  "customers.export":
    "export customers download records all database customer list csv bulk dump customers export",
};
const tokenize = s => s.toLowerCase().match(/[a-z]+/g) || [];
const vocabulary = new Set(tokenize(Object.values(examples).join(" ")));
const models = Object.entries(examples).map(([tool, text]) => {
  const words = tokenize(text);
  const weights = new Map(
    [...vocabulary].map(word => [
      word,
      Math.log(
        (1 + words.filter(w => w === word).length) /
          (words.length + vocabulary.size)
      ),
    ])
  );
  return { tool, weights };
});
export function propose(prompt) {
  const terms = tokenize(prompt.replace(/[\w.+-]+@[\w.-]+/g, "")).filter(t =>
    vocabulary.has(t)
  );
  const scores = models
    .map(({ tool, weights }) => ({
      tool,
      score: terms.reduce((s, t) => s + weights.get(t), 0),
    }))
    .sort((a, b) => b.score - a.score);
  if (!terms.length || scores[0].score - scores[1].score < 0.2)
    throw Error("Try one clear request, such as “Read support tickets”.");
  const { tool } = scores[0];
  if (tool === "payments.create") {
    const amount = prompt.match(/(?:₹|\bINR\s*)?([\d,]+)(?:\s|$)/i);
    if (!amount || /[.\-]\d/.test(prompt))
      throw Error(
        "Specify a whole positive amount, e.g. Pay 25000 to Demo Vendor"
      );
    return {
      tool,
      amount: Number(amount[1].replaceAll(",", "")),
      target: prompt.match(/\bto\s+(.+)$/i)?.[1] || "Demo Vendor",
    };
  }
  if (tool === "mail.send") {
    const target = prompt.match(/[\w.+-]+@[\w.-]+\.[a-z]+/i)?.[0];
    if (!target)
      throw Error(
        "Include an email, e.g. Email support@example.test: Case resolved"
      );
    return {
      tool,
      target,
      body: prompt.split(":").slice(1).join(":").trim() || "Demo message",
    };
  }
  if (tool === "documents.read")
    return {
      tool,
      target:
        prompt.match(/[\w-]+\.md/i)?.[0] ||
        (/invoice/i.test(prompt) ? "invoices.md" : "handbook.md"),
    };
  return { tool };
}
