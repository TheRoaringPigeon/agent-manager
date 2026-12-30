# Code review: why we use our own

Decided on 2026-12-30. The process itself is in `.agents/skills/debate-review/SKILL.md`.

## What we want from it

The user asks once and can trust the answer. Running `/code-review` again and again took too much attention: it found something every time, however small. At `high`, its instructions set a target of at least 5 findings and tell it to report anything it half believes. That suits a search for problems, but it never says "you are done".

## What was wrong with the first version

Four critics each argued with a defender, and the supervisor judged. Then the built-in review found a bug that all four critics had missed: the list of archived sessions could be erased. We looked into why.

- **Critics filtered themselves.** They were told to prove themselves wrong first and that thin arguments lose. One of them saw the faulty line and cleared it, because a comment said it was harmless.
- **Defenders rarely removed anything.** In 7 reviews, 5 of 71 findings were rejected outright. Defenders did improve some fixes.
- **Nothing asked whether a finding mattered.** About half were about maintainability or readability, and nearly everything true was fixed.

## What we do now

1. **A finder** reports everything it can name a failure for. A second one joins for changes of more than about 800 lines, and a security finder when the change calls for it.
2. **A skeptic** tries to make each finding happen, and rechecks what the finders cleared.
3. **The supervisor** holds the result against a written bar. Only what matters is fixed and reported. The rest is a count.

## What it costs

Finding problems only, without fixes or the main conversation, on Claude Opus 5.6. Dollars are API list prices, used to compare: most of the tokens are cached text, which is cheap. One run each, so these are rough.

| Change | Review | Tokens | Cost | Result |
|---|---|---|---|---|
| Archive, about 600 lines | First version | 2.03M | $3.00 | 3 small problems. Missed the erased list |
| | Built-in at `high` | 0.68M | $1.28 | 3 problems, 1 of them important |
| | New, two finders | 1.94M | $2.80 | 2 important problems, 8 minor ones kept out of the way |
| Terminals, about 900 lines | First version | 4.32M | $5.36 | 13 problems. Missed a crash the user ran into |
| | New, two finders and security | 3.07M | $3.74 | Found the crash, but the skeptic dismissed it. The rules were changed |
| | New, one finder and security | 2.24M | $3.08 | Reported the crash. Missed 1 of 4 other important problems |

With one finder, a change like the archive one should cost about $1.80. That is an estimate.

## Why we keep it

It costs about 1.4 to 2.2 times as much as the built-in review. For that, it tests its findings, leaves out what does not matter, fixes the rest and stops. It also found problems that no earlier review had, some of them still in the app. The saving is the user's attention, not tokens.

The built-in review is still good for a cheap, quick look.

## Once per change

Review the finished branch once, just before opening its pull request. A second round is for a change that was altered a lot afterwards, or that could lose data.

We considered a second round on every pull request, to catch what the first missed. We decided against it:

- It helps only with bugs that a reviewer sometimes catches. One freeze got past every version.
- A second finder in the same round gives a second look for about $1. A whole round costs about $3 on a large change.
- Expecting another round makes the first one easier to distrust, which leads back to reviewing again and again.

What slips through is fixed when someone meets it.

## What we do not know

- The new rules were adjusted using bugs we already knew about, so these tests flatter them. The final version has not been run as a whole.
- The first version caught some things the new one did not: misaligned emoji, lost terminal history, a memory leak, and long names no longer cut to two lines.
- Maintainability and missing tests no longer have their own reviewer.

If something serious slips through, find out why the review missed it and change the skill. If that keeps happening, or `/code-review` keeps finding important problems after it, go back to the built-in review.
