# Health cost simulator

A small copy of the American health system that runs on your computer. It has 338,000 made-up people,
each standing for 1,000 real ones, with families, jobs, insurance, illnesses and bills. They are treated in
4,516 real hospitals. The bills add up to the real $4.9 trillion of 2023. Then you can change a rule and see
who pays less, who earns less and how sure the answer is.

![A small town with homes in the middle and a hospital, doctors, insurers and government around them](docs/town.png)

_The town: 1,000 residents who together look like the country. Open
[`explorer/index.html`](explorer/index.html) in a browser to watch it run. No server is needed._

## What it says

- The US spends $13,432 per person and similar countries $7,393. **Prices and paperwork** explain most of
  the gap. The amount of care explains very little.
- Private plans pay hospitals about 2.2 times what Medicare pays, because **an insurer cannot walk away
  from the local hospitals**.
- **Even Medicare pays far more than public plans abroad, most of all for simple care.** Where it pays $100, German health
  plans pay $66 for a hospital stay, $41 for a scan in a hospital and $25 for an emergency visit. A day in an American hospital
  takes twice as much paid work.
- Over the years, **costs follow prices more than prices follow costs**. Where a hospital's costs had grown
  more, private plans did not pay more later. When Medicaid brought in more money, hospitals spent about half
  of it within two years.
- The most expensive fifth of hospitals gets 3.7 times the Medicare price, the cheapest fifth 1.6 times.
  **The expensive ones do not treat more poor patients, and they are not rated better than the middle.**
  They spend a little more on the same care and keep far more.
- Households pay nearly all of it, but only 11% at the counter. The rest is taxes, premiums and raises
  they never got.
- In today's dollars the country spent $8,342 per person in 1999 and $14,572 in 2023, **mostly because
  each stay, visit and prescription costs more**.
- **The dollars of 1999 are out of reach, but its share of the economy is not.** That takes a quarter less than today.
  Known changes to prices, paperwork, drugs and chronic illness save about a fifth together, whether the market, the law or
  one public plan holds prices down.
- **It is partly a market that fails, and mostly not a market.** Only $12 of each $100 is spent where buyers can
  compare and go elsewhere. Repairing the market in every way at once would close a little more than a tenth of the gap, and
  rules on prices about a quarter.
- For $67 of each $100 spent on privately insured patients, **something keeps the patient or the insurer from saying
  no to the price**. Where a buyer got the power to walk away, mostly by law, prices were often a quarter to a half
  lower.
- **Insurers work for whoever picks them, and for most workers that is the employer.** Small employers' plans pay hospitals
  and doctors more than plans that people buy for themselves. All insurers together gain when care costs more, because what
  they keep follows the bills. If workers picked their own insurer, it might save $64 billion a year, or cost a little.
- **A yearly limit on what patients pay that follows income would be fairer, but would not bring competition.** Even
  without any limit, patients would keep only about $11 of each $100 they save. More helps if the plan names a fair
  price, if workers pick their own insurer, and if a hospital without a contract gets only the usual price.
- **Without insurance through jobs everybody could be insured, for about 2% more.** Employers would pay out the money, and
  people would buy a plan on an exchange. Low incomes would gain and most high incomes lose, because today's tax break is worth
  most to them. The extra cost is for running the plans, and more for brokers, profit, taxes and fees than for paperwork. With
  plans as cheap to run as those of federal workers it would save a little.
- **Insurance for big bills only would be much simpler and save about 3.5%.** Families would pay for most visits
  themselves. But two thirds of the money is in the big bills, and there patients cannot bring the price down. With
  every repair to the market it would save about 9%.
- **The care itself is about a quarter of the bill:** the minutes of work, the things used up at what it costs to
  make them, the rooms and machines. Records, offices and insurers take almost as much, and makers and sellers add
  another sixth.
- **The same care could take about $406 billion a year less** (131 to 810), with habits that already work in other
  countries or other hospitals. But only about $90 billion of it would reach whoever pays, because prices do not
  follow costs. More would where hospitals have to compete.
- States that require a permit for a new hospital get far fewer of them, but **private plans do not pay more
  there**. When states suddenly raise Medicaid's pay to hospitals, most of the money is federal, and a tax on the
  hospitals often covers the state's part.
- The committee of the American Medical Association that advises on doctors' fees decides how money is divided among
  doctors. Its list mostly counts more minutes than doctors need, above all for reading pictures. Replacing it would hardly
  change the total.
- A quick visit to a nurse practitioner has to cost only about $50. But **easy care brings more patients**, so
  quick clinics alone save nothing. Paying all simple care what it has to cost would save about 4%.
- **Lower prices need not mean less care.** Patients use a little more when their part of the bill shrinks. If hospitals
  and doctors did less for less pay, which studies disagree on, a limit of twice Medicare's price would mean up to 2.4%
  less care.
- No single change closes the gap. The strongest package tried saves about 11%, and every dollar saved
  is somebody's income.

The [white paper](docs/white-paper.pdf) has the main points on two pages. [FINDINGS.md](FINDINGS.md) has the full story,
including where the model is wrong.

## The page

It has eleven chapters, and one is open at a time. The bar at the top and its Contents button lead to every
chapter and every part of it. Each chapter starts with its answer in a few sentences, and a click on an underlined
word explains it.

- **The town.** Residents go to work, to the doctor and to the pharmacy. A white bill goes to the insurer
  after each visit and coins come back. Buildings grow and shrink with the money that passes through
  them. Follow one patient, visit a home, switch to 1999, or pick a change and see what it does. The money map
  shows the whole country as moving dots, from the household that pays to the person or company that keeps the
  money. Below are the short answers of all chapters.
- **Why so expensive.** Where the gap with similar countries comes from, the same care in Germany, and the same care at four
  prices.
- **Since 1999.** What made spending rise, and four ways back.
- **Hospitals.** Look up any of the 4,516 hospitals and see its size, its patients, what it takes in and what it
  keeps, beside the others in its area. On a computer with RAND's file it also shows what private plans pay the
  hospital and who owns it. Then: which hospitals keep the most, why private plans pay so much more, whether the
  price or the cost comes first, and what states do.
- **Doctors' fees.** Who sets them, and what would happen without the committee.
- **The market.** Who sets the price of each $100, where competition works, where buyers cannot say no, who insurers work for, when
  sellers agree on prices, and what a repaired market would save.
- **What care takes.** Nine services taken apart into work, things, rooms and what is added on top, a day in a hospital here and
  in Germany, and what the same care could do without.
- **Simple care.** A small clinic to run yourself, and why cheaper care has not become a cheaper price.
- **Ideas.** Ways to let buyers say no, limits on prices and what speaks for and against them, an exchange in place of insurance
  through jobs, plans that work at any hospital, and insurance for big bills only.
- **54 changes.** What each would do to the country's bill and to the care people get, with ranges.
- **How sure is this?** The simulation against published numbers, what it leaves out, the words used, and all sources.

## Running it

Written for Node 24, like the rest of this repository. Run `npm install` once in the main folder.

```bash
npm run sim                        # list the commands
npm run sim -- today               # who pays and who receives
npm run sim -- why                 # why the US pays more
npm run sim -- germany             # the same care in Germany: prices, work and spending
npm run sim -- then                # 1999 beside today
npm run sim -- growth              # why spending rose since 1999, and what would bring that back
npm run sim -- levers              # 54 changes, with ranges
npm run sim -- basics              # what care takes, what is added on top, and what could go
npm run sim -- hospitals           # what real hospitals report and are paid, and what moves first
npm run sim -- refuse              # where nobody can say no to a price
npm run sim -- insurers            # who insurers work for, and what they gain when care costs more
npm run sim -- limits              # if the most patients pay in a year followed their income
npm run sim -- exchange            # if nobody got insurance through a job
npm run sim -- open                # if any plan worked at any hospital, in any state
npm run sim -- bigbills            # if insurance paid only for big bills
npm run sim -- states              # states with and without permits, and Medicaid's raises
npm run sim -- validate            # the model against published numbers
npm run sim -- trace senior        # one simulated person's year
npm run sim -- all                 # everything, saved to results/ and to the page (a few minutes)
```

Add `--agents 50000` for a faster, rougher run, or `--seed 2` for a different set of people.

## What is where

| Path                                             | What it holds                                                                                                                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`FINDINGS.md`](FINDINGS.md)                     | what the simulator says and how far to trust it                                                                                                                              |
| [`docs/white-paper.pdf`](docs/white-paper.pdf)   | the main findings on two pages                                                                                                                                               |
| [`docs/MODEL.md`](docs/MODEL.md)                 | how it works, its limits, and how to change it                                                                                                                               |
| [`results/REPORT.md`](results/REPORT.md)         | every result table (generated)                                                                                                                                               |
| [`results/PARAMETERS.md`](results/PARAMETERS.md) | every input with its source and how sure it is (generated)                                                                                                                   |
| `params/`                                        | **the inputs to edit**, one JSON file per subject                                                                                                                            |
| `data/`                                          | national accounts, jobs and wages, hospitals' reports and how they changed since 2016, new hospitals, the minutes and supplies on Medicare's lists, saved correction factors |
| `src/`                                           | the model                                                                                                                                                                    |
| `explorer/`                                      | the page; `data.js` and `hospitals.js` are generated                                                                                                                         |
| `test/`                                          | tests, run by `npm test` in the main folder                                                                                                                                  |
| `scripts/`                                       | rebuild `data/` from the downloaded CMS and BLS files                                                                                                                        |

## What it is not

It is a research model, not a forecast. It measures money, not health.

- **Invented:** the people and their employers.
- **Real:** the hospitals, with the size, patients, income and spending they report to Medicare for 2023. They
  fill in these reports themselves, and single numbers can be wrong.
- **Also real:** what private plans pay 2,872 of the hospitals, and who owns 4,021 of them, from a study
  by RAND. Its terms allow noncommercial use but no posting, so these numbers are not in the repository
  and the saved results only show groups. [Changing the model](docs/MODEL.md#changing-the-model) says how
  to add them. Without them the answers hardly change.
- **Filled in by the model:** what private plans pay the other hospitals, and how strong each insurer is
  in each place. This makes the country as a whole come out right. It says nothing about any single
  hospital, so the page does not show it.
- **Insurers:** six have real names because their market shares are published. Nothing the model says about one
  of them is a fact about that company.

Same terms as the rest of the repository: code is [MIT](../LICENSE), and inputs, results and text are [CC
BY 4.0](../LICENSE-DATA). Published numbers quoted in them stay under their publishers' terms. RAND's may
only be used noncommercially.
