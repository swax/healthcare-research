# How the simulator works

For readers who want to check the model or change it. What it says is in
[FINDINGS.md](../FINDINGS.md). Every input with its source is in
[PARAMETERS.md](../results/PARAMETERS.md).

- [Overview](#overview)
- [Inputs](#inputs)
- [People](#people), [coverage](#coverage) and [markets](#markets)
- [Prices](#prices)
- [Care](#care) and [one year](#one-year)
- [Squaring with the national accounts](#squaring-with-the-national-accounts)
- [Hospitals](#hospitals)
- [Where the money goes](#where-the-money-goes), [who sets the price](#who-sets-the-price), [who can say
  no](#who-can-say-no) and [who insurers work for](#who-insurers-work-for)
- [Why the US pays more](#why-the-us-pays-more) and [the same care in Germany](#the-same-care-in-germany)
- [The simulated 1999](#the-simulated-1999) and [why spending grew since](#why-spending-grew-since-1999)
- [What simple care has to cost](#what-simple-care-has-to-cost)
- [Levers](#levers) and [ranges](#ranges)
- [Checks](#checks)
- [The town and the money map](#the-town-and-the-money-map)
- [Limits](#limits)
- [Changing the model](#changing-the-model)

## Overview

The simulator builds a small copy of the country: 338,000 people, each standing for 1,000, and the 4,516
real hospitals that treat them. The people live in families, have jobs and insurance, get sick, see doctors
and receive bills. The bills add up to
national totals that can be compared with the official accounts. To test a policy, the same people live
the same year again under other rules.

| Step         | What it does                                                | Code in `src/`                                                                                                                                                                             |
| ------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. People    | Ages, families, health, work and income                     | `population.ts`                                                                                                                                                                            |
| 2. Coverage  | Who is insured by what, and on which terms                  | `coverage.ts`, `plans.ts`                                                                                                                                                                  |
| 3. Markets   | 895 areas with their real hospitals, and six insurers       | `filings.ts`, `markets.ts`                                                                                                                                                                 |
| 4. Care      | How much care each person would use                         | `care.ts`                                                                                                                                                                                  |
| 5. One year  | What happens to each person, at what price, and who pays    | `prices.ts`, `year.ts`                                                                                                                                                                     |
| 6. Squaring  | National totals, matched to the official accounts           | `simulate.ts`, `accounts.ts`                                                                                                                                                               |
| 7. Hospitals | Revenue, cost and margin of every hospital                  | `hospitals.ts`, `reported.ts`, `claims.ts`, `follow.ts`                                                                                                                                    |
| 8. Money     | The route of every dollar, and who set its price            | `flows.ts`, `setters.ts`                                                                                                                                                                   |
| 9. Questions | Why the US pays more, what levers do, how sure we can be    | `rootcause.ts`, `germany.ts`, `refuse.ts`, `insurers.ts`, `limits.ts`, `premiums.ts`, `exchange.ts`, `open.ts`, `oneprice.ts`, `bigbills.ts`, `levers.ts`, `validate.ts`, `sensitivity.ts` |
| 10. 1999     | 1999 beside today, why spending grew, and four ways back    | `then.ts`, `growth.ts`                                                                                                                                                                     |
| 11. A clinic | What a short visit has to cost, from pay, rent and supplies | `clinic.ts`                                                                                                                                                                                |
| 12. Recipes  | What services take in minutes, materials and machines       | `basics.ts`                                                                                                                                                                                |
| 13. Pictures | The town and the money map                                  | `town.ts`, `explorer.ts`, and `../explorer/`                                                                                                                                               |

Three choices shape everything else.

- **Same people, same luck.** Every random draw belongs to one person and one purpose. Under a new
  policy the same people fall ill, so the difference between two runs is the policy and not chance.
- **Head counts are inputs. Who is in each group is a result.** The model is told that 61 million
  people have Medicaid. It works out how old, sick and poor they are.
- **Raw results, corrections and copied money stay apart.** The report shows how far the simulated
  bills were off before they were matched to the accounts.

## Inputs

All inputs are in `params/`, one JSON file per subject. Each one has a value, a unit, a source, a note
and a label for how sure we are.

| Label        | Meaning                                                                |
| ------------ | ---------------------------------------------------------------------- |
| `reported`   | Read from the source                                                   |
| `estimate`   | Derived from the source, or entered from memory where the note says so |
| `calibrated` | Set so the model reproduces a published figure                         |
| `assumption` | Judgement. No source settles it                                        |

Some also have a low and a high value, used for the [ranges](#ranges). `evidence.json` holds the
published findings the results are compared with, and `levers.json` holds numbers that matter only once
a policy is switched on. `1999.json` lists the inputs that had another value in 1999, and a few that only serve to
compare the two years. `germany.json` holds what care costs and takes in Germany, and is only used to compare. A few constants that only shape a curve sit in the code, next to where they are used.

`data/` holds seven derived files: the national accounts by service and payer (`nhe.json`), jobs and wages by
employer (`labor.json`), what every hospital reports (`hospitals.json`), what happened to hospitals since 2016
on average (`over-time.json`), general hospitals that opened (`openings.json`), and the saved correction factors
for each year (`calibration.json` and `calibration-1999.json`). An eighth, `rand.json`, has what private plans
pay each hospital and who owns it. RAND does not allow posting that, so git ignores the file, and the model also
runs [without it](#without-rands-file).

## People

- **Ages** follow the census bands exactly, with men and women spread evenly within each band.
- **Households** are family units: people who share an income and can share insurance. Roommates count
  separately. That gives about 170 million units, close to the number of tax returns. Each of the 3.6
  million newborns has a mother in the same household, and some grown children live with their parents.
- **Income** is a multiple of the poverty line. It depends on the number of earners and on one hidden
  number per household for how well off it is. The same number also makes people a little healthier and
  more likely to work.
- **Health** is a set of 16 conditions. Rates by age for twelve of them come from the CDC's adult
  survey. A shared frailty makes conditions cluster in the same people, as they do in real life.
- **Habits** differ too. Some people almost never see a doctor, however sick they are.

## Coverage

Each program scores how likely a person is to be in it, from age, work, income, disability and family.
All scores then move by one constant until the head count matches the published one. Programs are filled
in this order:

1. Medicare, from age 65 or earlier with a serious disability
2. Military families
3. Employer plans, decided family by family: a worker is offered a plan, and it may cover the others
4. Medicaid, then CHIP
5. Plans that people buy themselves
6. Everyone left is uninsured

Medicare members then split between the traditional program and private plans. Some also have Medicaid,
a supplement or a retiree plan.

**Who buys a plan** depends on income, age and frailty. How readily somebody sees a doctor makes no difference. That is
set so that insurers pay about $5,400 a year for each member of such a plan, as they reported for 2023
([NAIC](https://content.naic.org/sites/default/files/topics-industry-snapshot-analysis-reports-2023-annual-report-health.pdf)).
In 1999 there were no subsidies for such plans, so there people who like to see a doctor buy one more readily. That is an
assumption.

| Coverage      | Millions | Coverage                    | Millions |
| ------------- | -------: | --------------------------- | -------: |
| Employer plan |    157.5 | Medicare                    |     65.2 |
| Medicaid      |     61.0 | of these, in a private plan |     31.9 |
| Own plan      |     17.5 | of these, also on Medicaid  |     12.5 |
| CHIP          |      7.0 | Uninsured (what is left)    |     24.9 |
| Military      |      5.0 |                             |          |

Workers belong to synthetic employers of five sizes, and everyone at one employer has the same plan.
The size decides the typical deductible and whether the employer pays the claims itself. Families pay
at most twice a single person's deductible and yearly limit.

## Markets

**The hospitals are real.** Every hospital that treats Medicare patients sends Medicare a yearly report. The
model uses the reports for 2023 of all general hospitals: 4,516, among them 1,359 small rural hospitals and
64 children's hospitals. Left out are federal hospitals, hospitals without overnight patients, and hospitals
for one kind of need, such as psychiatric or rehabilitation care.

- **Areas.** 385 metro areas, and 510 rural ones a few counties wide (the first three digits of the ZIP code).
  Each area gets simulated people in proportion to its hospital stays.
- **Reports are used as filed.** Names and cities are completed where they are cut off or misspelled. A report
  that cannot be right, with no revenue or revenue far from cost, is replaced by the one from the year
  before. That was needed for 52 hospitals, and 26 more have no accounts that can be used. Eight large
  hospitals filed the wrong kind of owner. Mayo's in Rochester, for one, said that a city runs it. They are
  corrected from [Medicare's list of hospitals](https://data.cms.gov/provider-data/dataset/xubh-q36u).

Two things are not in the reports: which hospitals negotiate together, and how strong each insurer is.

- **Owners are real.** RAND lists the owners of 4,021 hospitals as part of its price study
  ([RAND](https://www.rand.org/pubs/research_reports/RRA1144-2-v2.html)). One owner's hospitals in an area
  count as one system, and 880 hospitals stand alone. The 495 that are not listed, such as children's
  hospitals, go with those that share a distinctive word in their name. In 74% of metro areas one owner
  then has at least half of the stays. KFF counts 76%.
- **The strength of insurers is filled in.** The six insurers carry real names because their national
  market shares are published. Their shares in each area are drawn at random around those. **They say
  nothing about a real town,** and the page never shows them next to one.

Nothing the model says about an insurer is a fact about that company.

### How much care a hospital gives

A report shows stays, charges, income and spending. It does not show what private plans paid, or which
patients had a private Medicare plan. So the amount of care is worked out, the same way for every hospital:

- **A stay** counts for what Medicare paid that hospital per stay. This reflects how hard its cases are. Other
  patients' stays count 0.78 of a Medicare stay, because many are births.
- **Outpatient care** follows from its share of the hospital's charges. A dollar of outpatient charges counts
  0.8 of a dollar of inpatient charges.
- **Whose care it is.** The reports give Medicare's share of stays and Medicaid's share of charges. Medicare's
  share of outpatient care is taken as 0.75 of its share of stays. Private Medicare plans get the share they
  have in the state. Uninsured patients get 60% of the care that nobody paid for. The rest belongs to private
  plans and small programs.
- **Hospitals that Medicare pays in another way.** Medicare pays small rural hospitals what their care
  costs plus 1%, so their care counts for that. Children's hospitals and all of Maryland are measured by
  their income. What employed doctors bring in is left out. It is taken as 0.65 of what a hospital spends
  outside patient care.

These five numbers are estimates, from 0.78 for a stay to 0.65 for doctors. National totals do not depend on
them, because each payer's care is known from the simulated people. They only decide how it is spread over
the hospitals.

## Prices

**Public programs announce a price.** Everything is measured against what Medicare pays.

| Payer                      | Hospital care | Doctors |
| -------------------------- | ------------: | ------: |
| Traditional Medicare       |          1.00 |    1.00 |
| Private Medicare plans     |          0.96 |    0.96 |
| Medicaid, with supplements |          1.06 |    0.72 |
| CHIP                       |          0.95 |    0.95 |
| Military                   |          1.00 |    1.00 |

**Private insurers negotiate**, one hospital system at a time. What they pay a hospital today is worked
out in three steps.

**1. What hospitals like it get.** The average of the state, moved by what sets the hospital apart:

```
log(price) = the average of its state
           + 0.20 × its owner's share of the local stays
           + 0.12 × how much more it spends on the same care than others in its state
           + 0.66 × how much more of its income it keeps than others in its state
           − 0.50   if it is a small rural hospital
```

- **All four effects are measured** on the prices and reports of 2,872 hospitals, by comparing hospitals
  within a state. They describe who is expensive. They do not mean that costs cause prices, and no policy
  uses them that way. [Over the years](#prices-and-costs-over-time) prices did not follow costs.
- **Only the owner's share matters for a policy,** the one that breaks up large systems. These prices show
  an effect of 0.14, published studies more, so 0.20 is used (range 0.10 to 0.35).
- **The state averages** are those of RAND's study. Prices in the most expensive states are more than
  twice those in the cheapest. Maryland sets hospital prices itself and is put 13% below the average.

**2. What insurance claims show.** RAND's claims of 2020 to 2022 have a price for 2,872 hospitals, which
give 81% of all care to private patients. This price counts for 70% and the first step for the rest (on a
log scale). It counts for less where there are few patients behind it: for half as much at $0.1 million of
care. Hospitals without a price stay at the first step, and chance moves them up or down as much as real
prices differ.

RAND saw about 6% of what private plans pay hospitals, so some of the differences between single hospitals
are chance. That is why its price does not count fully. Between groups of hospitals, their own books show
0.8 of the differences that claims show. Between single hospitals it is 0.5 to 0.8. The answers hardly
depend on this: with any weight from 0.55 to 1, a cap at twice Medicare saves 15% to 17% of what private
plans pay hospitals.

**3. Who pays more and who less.** Around a hospital's own price, an insurer pays less the larger its
share of the local market is (−0.70 × share), and employers that pay the claims themselves pay 8% more.
Plans that people buy for themselves pay less than those of small employers: 7% less to doctors, 13% less for hospital stays
and 26% less for hospital care without a night
([Hanson et al.](https://doi.org/10.1377/hlthaff.2024.00913)). All of these come from published studies. For 1999 nothing is
known about plans that people bought, so there they pay like employers.

**The national average** is set to 2.21 times Medicare. The range of 1.67 to 2.54 covers what the hospital
association's survey, CBO and RAND say. Averaged over the bills of the simulated year it is 2.23, because
the mix of care is a little different.

To see what the average means, split it in two:

```
price = extra cost of one more patient + what the buyer would lose without a deal
2.21  = 0.68                           + 1.53            (in multiples of Medicare)
```

The second part is the buyer's dependence. It does not follow from cost, and most of it remains even
where many hospitals compete.

**The fallback matters.** If the law limits what a hospital can collect without a contract, negotiated
prices above that limit move 90% of the way toward it (range 50% to 100%). The figure comes from
private Medicare plans. They negotiate with the same hospitals and pay within a few percent of
Medicare's price: 5.6% less in 2009 and 2012
([Baker et al.](https://www.gsb.stanford.edu/faculty-research/publications/medicare-advantage-plans-pay-hospitals-less-traditional-medicare-pays)),
about the same in a 2026 study
([Brookings](https://www.brookings.edu/articles/do-medicare-advantage-plans-still-pay-hospitals-prices-close-to-traditional-medicares/)).
The model uses 0.96. A hospital that refuses can collect only Medicare's rate. Members can also go back
to traditional Medicare, which may explain part of it.

**A fallback without Medicare.** The usual price of a state is today's average over all its hospitals and private
plans. If a hospital without a contract gets that, prices above it move toward it in the same way. Lower prices stay
where they are, although hospitals might raise them.

**Contracts can tie an insurer's hands.** Some systems demand that a plan take all of their hospitals or none, or that it
send nobody elsewhere. The White House's economists expect prices to fall by 18% at such hospitals and by 10% at their
doctors, for the 24% of people in areas where this matters. Spread over the country that is 4.3% and 1.3%. A ban counts
for a quarter of that here. The range goes from 6% of it, about what Congress's budget office expects, to all of it.

**What Medicare pays does not enter the bargain.** Studies find that hospitals pass on little or nothing
of what Medicare leaves unpaid. To show what would change if they did, the report lowers the private price
by 20 cents for every dollar that Medicare would add (range 0 to 33 cents,
[Frakt](https://pmc.ncbi.nlm.nih.gov/articles/PMC3160596)). Where Medicaid came to pay more, private prices
[hardly moved](#prices-and-costs-over-time).

Prices of private doctors average about 1.36 times Medicare. They differ by service: 1.15 for a
mental-health visit, 1.22 for primary care, 1.35 for a specialist, 1.40 for scans and lab tests and 1.60
for procedures. Practices owned by hospitals charge 14% more. The insurer's size, the state and local luck
matter about half as much as they do for hospitals.

### Without RAND's file

Hospitals of an area with a distinctive word in common in their names then count as one system. That
leaves 69% of metro areas with one dominant system, so more are joined at random until it is 76%. Every
price is the first step plus chance. No lever moves by more than about $3 billion a year.

## Care

There are 34 kinds of care: 13 medical services, births and newborns, 11 classes of drugs, five kinds
of long-term care, and dental care, equipment and over-the-counter products. One more, the visit to a quick
clinic, exists only when a policy opens such clinics. Today's few are counted as doctors' offices.

**Need.** Each person's need for a kind of care depends on:

- their conditions and frailty
- a "bad year": one draw per person that raises hospital stays, surgery, infusions and drugs together
- how readily they seek care
- luck of their own

Needs are scaled so that average use by age keeps its published shape and two anchors hold: use per
employer-plan member under 65 (HCCI claims), and spending per member of traditional Medicare (MedPAC).
Medicaid, the uninsured and private Medicare plans are predictions. What insurers pay for own plans is set through
[who buys them](#coverage).

Nobody can see a doctor every day, so use levels off as need grows:

```
use = need / (1 + need / ceiling)      for example 60 specialist visits a year
```

**Coverage and price.** People use less of what they pay for, and some coverage opens fewer doors:

```
actual use = use × access × exp(−1.5 × felt share × sensitivity)
```

Sensitivity differs by kind of care. Access compares people with a privately insured person of the same
health. For Medicaid members it is 0.8 for office visits and 3.5 for emergency visits.

The felt share is the part of the bill that a patient expects to pay in the end:

- **It follows from the plan.** Nobody knows in January how ill they will be. So the model takes what a family of
  this size and age usually needs, about $7,400 for each person with private insurance, and lets it vary as much as
  real years do. The plan's deductible, its part of each bill and its yearly limit then give the share that the
  family pays on average.
- **It counts in full up to 31%, and beyond that a fifth.** On average the families in the RAND experiment never paid
  more than 31% of their bills, because all had a yearly limit. What people do beyond it has to come from
  estimates ([RAND's review](https://www.rand.org/pubs/monograph_reports/MR1355.html)). With the full curve patients who
  pay everything would use 25 units of care for every 100 with free care. The review's numbers give about 55.
- **The 1.5 is tuned on the RAND experiment,** which the simulated families go through again. They pay 25% or 95% of
  each bill until they reach a limit of 7.1% of their income. They then use 81 and 70 units for every 100 with
  free care. The real families used 81 and 69.
- **People without insurance** act as if they paid 22% of the bill, since much of it is never paid. That number is
  set to the Oregon lottery.

**When a policy changes prices,** patients respond to that as well. If care costs a tenth less, a patient who pays part of the
bill pays a tenth less, and uses more care, as with a slightly better plan. The model works this out for each person and each
kind of care, from what is paid at that person's hospital and doctors:

- **Fixed charges do not follow the price.** Most private plans ask the same amount for every visit and every drug, and
  traditional Medicare the same for every hospital stay. Medicaid asks for next to nothing.
- **Deductibles and yearly limits do not either.** They are in dollars, so patients pay a larger share of smaller bills. That
  takes back part of the effect.
- **What hospitals and doctors do is a separate question,** answered by [a second number](#levers).

When a policy changes someone's coverage, barriers to care go away. Extra emergency and hospital use
mostly stays with the person: 80% of it, on a log scale. Evidence is mixed. Emergency visits rose in
Oregon's lottery and fell after the Massachusetts reform
([Kowalski](https://www.nber.org/papers/w24647)).

## One year

For each person and kind of care, the model draws how often it happens and what each time costs. Births
follow from the family. Long-stay care is all year or not at all, and a brand-name drug is taken for a
year or not at all. The care is valued at Medicare's price, then the payer's own price applies:

- **Private plans:** copays, a deductible, a share of the rest, and a yearly limit. In
  high-deductible plans patients pay a drug's list price until the deductible is met, while the insurer
  keeps the rebate.
- **Traditional Medicare:** a deductible per hospital stay, 20% of doctor and outpatient bills, and a
  share of drug costs. A supplement, a retiree plan or Medicaid pays most of this for those who have
  one.
- **Private Medicare plans:** a share of each bill up to a limit.
- **Medicaid, CHIP, military:** little or no payment by the patient.
- **Uninsured:** patients pay part of the private price (18% for hospitals, 55% for doctors). The rest
  of the cost is never paid.

**Other rules for what patients pay.** A policy can raise deductibles, make the yearly limit a share of the family's
income, drop the limit, or let patients pay the same part of every bill until they reach it. It can also give everybody
one plan for big bills only. Whatever follows income holds for the family as a whole. Two things then change:

- **Use.** The share that a family expects to pay goes up or down, and its use of care with it, as [above](#care).
- **Price.** The model works out how much patients would keep of each dollar saved at a place that charges a fifth less,
  today and under the new rule, for care that can be planned and for hospital stays. For every cent more they keep,
  private prices of that care fall by 0.37%, and by 16% at most. The study behind it finds 0.74%, and trials found that
  patients who pay more do not look for lower prices. So the range goes from 0 to 0.74%, and the middle is halfway.

`limits.ts` compares four designs this way: today's plans, a limit of 7.5% of income, no limit, and half of every bill up
to a limit that follows income.

**Insurance for big bills only** is the plan that RAND studied
([Liu](https://www.rand.org/pubs/rgs_dissertations/RGSD375.html)). Everybody with private insurance or none is in it. A
family pays all of its bills up to 10% of what it earns above the poverty line, 5% of each further bill, and at most
14.5%. Check-ups are free. Taxes pay the rest, and they are spread like today's. Premiums end, except for dental plans and
for supplements to Medicare. Three more things are assumed:

- The plan needs half of the overhead of the plans it replaces (range 30% to 90%).
- Bills below the line cause 15% of all billing work of doctors and hospitals. Half of that goes, because these bills need
  no claim (range none to all).
- Prices stay those of private plans, unless a repair to the market lowers them.

`bigbills.ts` works out four things: how many visits and how much money fall below the line, what each part of the plan
saves and what repairs to the market add, who pays by income, and what the same plan would cost if it covered everybody.
In that last case it pays everyone the same prices, and care can grow by at most 6%, as with one public plan.

## Squaring with the national accounts

The simulated bills are matched to the national health accounts for 2023 in three layers.

1. **Raw.** What claims-based prices and use add up to, with nothing adjusted.
2. **Corrected.** One factor per payer and line of the accounts, held between 0.5 and 2. Where the
   simulation is still too high, that line is scaled down. This happens mostly to hospital bills paid
   by patients. When a policy moves bills from plans to patients, the line as a whole keeps its correction. Otherwise
   part of the money would vanish on the way and look like a saving.
3. **Copied.** Money that no simulated person generates: veterans' care, workers' compensation and
   other programs, public health, research, construction and government administration.

The total therefore equals $4,925 billion by construction, and only the raw layer is evidence.
[REPORT.md](../results/REPORT.md) lists the raw result and the factor for every large line.

What insurers keep for running costs and profit is a share of premiums that depends on the kind of plan: 7.5% where an
employer pays the bills itself, 14.3% where it buys insurance, 18.3% in plans that people buy for themselves, 13.5% in
private Medicare plans, 10.5% in Medicaid's and 20% in supplements. The shares come from regulators, a survey of employers, MedPAC and the accounts, and the one for supplements is an estimate.
All together are matched to the accounts, which moves private Medicare plans to 10.6%.

When a policy changes the claims, what insurers keep changes by the same percentage (range 65% to 120% of it). That is read
off the national accounts. In every year since 1960 private insurers kept between 8% and 14% of premiums. From 1970, 1980 or
1990 to 2023, a rise of 1% in the bills per person went with 0.97% to 1.15% more kept. From 1999 on it was 1.22%, and since
2010 0.66%. Nobody has seen what happens when the bills fall by a lot.

Of what insurers keep, 13% is profit at private plans, 8% at Medicare plans and 18% at Medicaid plans, as
regulators counted for 2023
([NAIC](https://content.naic.org/sites/default/files/topics-industry-snapshot-analysis-reports-2023-annual-report-health.pdf)).
Plans that employers fund themselves are assumed to be like other private plans, and 1999 like 2023. This
only divides the money between running costs and profit. No saving depends on it.

## Hospitals

A small market holds only a few simulated patients, too few to judge a hospital's books. So the care that all
simulated people use is divided over the real hospitals, payer by payer, as their reports say. Each
hospital gets its own private prices.

- **What a hospital keeps today** is the share of its income that it reports. All are moved by the same small
  step so that together they keep 5.1%, as MedPAC counts.
- **Costs follow revenue.** Where revenue per patient is 10% higher, cost is about 6% higher, or 2% at
  for-profit hospitals. The reports alone show 6% to 7% and 3% to 6%, but there revenue and cost rest on
  the same count of care, which makes them move together. If only the revenue counts that goes with higher
  prices in insurance claims, it is 5.2% (give or take 1.4) and 2.2% (give or take 2.7). A study of 1996
  to 2009 also finds that nonprofit hospitals adapt more: they cut their spending by all they lost, and
  for-profit hospitals by nothing ([White and
  Wu](https://www.rand.org/pubs/external_publications/EP66107.html)). The number of hospitals in trouble
  is also shown for 3.5% and 9%.
- **A policy that lowers revenue lowers cost by the same rule,** up to 20%. Hospitals
  [followed over the years](#prices-and-costs-over-time) had spent 61 cents of each extra dollar after three
  years, give or take 41.
- **At risk** means losing more than 5% a year.
- **What a payer leaves unpaid** is its patients' share of all that hospitals spend, minus what it pays.
  Each patient's share follows the amount of care, counted at Medicare prices. This is wider than MedPAC's
  count of the cost of Medicare patients, so the gaps are larger.
- **What the reports show by themselves** is in [REPORT.md](../results/REPORT.md#what-real-hospitals-report):
  hospitals grouped by owner, by patients and by size, and states by private price. Nothing there is simulated.
- **What claims show** is there too, under [What private plans really pay each
  hospital](../results/REPORT.md#what-private-plans-really-pay-each-hospital). `claims.ts` sets prices
  beside reports, and `fit.ts` measures what goes with what. It compares hospitals within a state or an
  area and treats the hospitals of one company as one piece of evidence. Large hospitals and prices with
  many patients behind them count for more.
- **For-profit and public hospitals** are compared with nonprofit ones of the same state that are alike in size,
  teaching, share of the local stays and share of poor patients. What cannot be seen, such as a good name or a
  rich neighborhood, may still explain part of the difference.

**The private price, from the hospitals' own books.** Take what hospitals took in, subtract what Medicare
and Medicaid paid, and divide by the care given to everyone else with insurance. Small programs such as
workers' compensation cannot be told apart from private plans here. This gives 2.13 times Medicare. Changing
one estimate at a time moves it between 1.77 and 2.60, so the reports cannot settle whether 1.7 or 2.2 is
right.

### Prices and costs over time

High prices and high costs go together in any one year. `follow.ts` asks which of them moves first. It is
separate from the model: `npm run sim:derive:over-time` reads the yearly reports of 2015 to 2024 and three
rounds of RAND's claims, and saves averages in `data/over-time.json`. The results are in
[FINDINGS.md](../FINDINGS.md#what-comes-first-the-price-or-the-cost), and all tables in
[REPORT.md](../results/REPORT.md#do-private-prices-rise-after-costs-rose).

| Question                 | What is compared                                                                                                                                                 | What is measured                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Do prices follow costs?  | Hospitals whose spending on the same care grew more, and less, from 2016 and 2017 to 2018 and 2019, or in the years of the claims                                | How the private price changed from RAND's round 4 to round 5 |
| Do costs follow money?   | Hospitals where Medicaid's pay for the same care jumped in one year, by a third up or a quarter down at least, and stayed there, and those where it hardly moved | The part of the extra income that was spent                  |
| Does money follow costs? | Hospitals where temporary staff came to cost more, and less, from 2018 and 2019 to 2021 and 2022                                                                 | The part of the extra spending that came back as income      |
| What grows after what?   | Hospitals whose income or spending grew more, and less, over two years                                                                                           | How both grew in the next two or four years                  |

- **Like with like.** A hospital is compared with itself some years before, and that change with the changes at
  others in its state. The number of stays, the days in them and the share of outpatient care are held
  constant. Small rural hospitals are left out, because Medicare pays them what they spend. So are Maryland,
  which sets prices itself, and Washington, D.C.
- **Why sudden jumps.** A hospital that takes on harder cases earns more and spends more, and neither causes
  the other. Harder cases rarely come from one year to the next. Medicaid's raises do.
- **What counts as a jump.** Medicaid's pay for the same care is at least 35% up or 26% down on the year before.
  It is still that far away a year later, and it had moved by less than about 15% the year before. There are 611 of them
  from 2018 to 2023, 447 up and 164 down. The reports do not give the reason, and none is assumed.
- **Only money that really came in counts.** About 57 cents of each dollar that Medicaid paid more showed up in
  total income. The rest took the place of other money, or was only booked under another name. The question
  is what became of the 57 cents.
- **Taxes mostly drop out.** Many raises are paid for by a state tax on hospitals, which counts as spending. It
  has to be the same for all hospitals of a kind and is 6% of patient revenue at most
  ([KFF](https://www.kff.org/medicaid/5-questions-and-answers-about-medicaid-and-provider-taxes/)). So it hits the
  hospitals that got a raise and those next to them about equally. States can get exceptions, and a hospital pays
  the tax on the raise itself, so a few cents of each dollar may still be tax.
- **Tested where the truth is known.** `test/follow.test.ts` makes up a country of 2,700 hospitals, with harder
  cases, longer stays, money booked under the wrong payer and mistakes in the reports:

  | Truth, in cents of each extra dollar | What the method finds |
  | ------------------------------------ | --------------------- |
  | 0 spent, 0 come back                 | 10 and 21             |
  | 60 spent, 20 come back               | 69 and 35             |
  | 100 spent, 100 come back             | 100 and 98            |

  So it reads up to 10 cents too high for money and up to 20 for costs. Prices that follow costs by half show
  up as 1.2% to 1.5% for every 10%, and prices that do not follow as nothing. A first version looked at all
  changes in Medicaid's pay instead of jumps. It found up to 38 cents where nothing was spent. The report only
  shows it for comparison.

- **RAND's rounds are not alike.** Each has other employers and insurers in it, and round 4 has more claims from
  states with low prices. Changes at a single hospital are partly chance. A price that is 10% higher goes with
  2.1% more income in the hospital's own books, but one that rose by 10% between rounds only with 0.5%.
- **What it cannot show.** Whatever happens to all hospitals of a state at once drops out of the comparison. So
  it says nothing about who pays for costs that rise everywhere.

**Where Medicaid's jumps came from.** `raises.ts` counts them by state and year. The same rule is applied to
Medicare's basic price for a stay, to see how unusual they are. A jump up can also mean that patients went away, so
raises are split by whether Medicaid's money or its patients moved by more than a tenth. The programs of extra pay
in `params/states.json` come from laws and official papers. A raise counts as on record if it falls into the state
and the year of such a program. That makes the program the likely reason. It is not proof, and states with many
raises were searched first.

One input is taken from it: how much of what hospitals save on billing reaches payers. Another is checked
against it: how much of a change in income they spend.

## Where the money goes

**In.** Households pay at the counter, through premiums, through taxes, and through raises they never
got because the employer bought insurance instead.

- Employer premiums are shared equally by everyone with an employer plan. Workers see 17% (single) or
  29% (family) taken from pay. The rest counts as lost raises.
- What each level of government must raise is shared out by income and tax rate. Borrowing is treated
  as if taxes paid for it.
- Medicare premiums cover 14% of Medicare. Supplements are paid by the people who hold them.
- The federal government pays 69% of Medicaid. It also pays $80 billion of credits toward plans people
  buy themselves.

**Out.** Wages come from the federal job survey, plus benefits. Doctors who own their practice are
missing there, so their income comes from a study of tax records. The shares for supplies, buildings and
surplus come from [this repository's flow model](../../docs/data-model.md). Whatever is left is shown as
purchased services that cannot be traced.

**Under a policy,** a price cut is somebody's lost income. Drug makers carry cuts in drug prices.
Hospitals first cut costs as described above, then lose surplus. Doctors carry 80% of a cut in their
fees. Less billing work means fewer office staff.

**Lower costs do not lower prices by themselves.** A quarter of what hospitals and practices save on billing
reaches payers (range none to 80%), and the rest stays with them. Nobody has measured this for savings. It is
taken from the reverse: of extra costs for temporary staff, 24 cents of each dollar came back as income.
Under one public plan, which sets its own prices, nothing comes off them.

## Who sets the price

`setters.ts` sorts all health spending of a year by the deal behind the price. The national accounts say who
pays, which is a different question. A patient's deductible pays a price that the insurer agreed to, and a
Medicare member's supplement pays a price that Medicare posts. So the spending of the simulated people is sorted
by who covers them and what they bought, after it has been matched to the accounts. The groups add up to all
health spending.

| Group                                                      | What is in it                                                                                                                                                    |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A government posts it                                      | Hospitals and doctors for people with traditional Medicare, Medicaid, CHIP or military cover, and what public programs pay dentists, nursing homes and home care |
| An insurer bargains, with Medicare's price to fall back on | Hospitals and doctors for members of private Medicare plans                                                                                                      |
| An insurer bargains for it                                 | Hospitals and doctors for people with an employer plan, their own plan or no insurance                                                                           |
| Only one company may sell it                               | Brand-name drugs after rebates, and what the makers get for drugs that hospitals and clinics give                                                                |
| Buyers can compare and go elsewhere                        | Generic drugs, drugstore goods and glasses, and what people and private plans pay for dentists, therapists outside hospitals, home care and nursing homes        |
| Running the insurance                                      | What insurers and programs spend on themselves, and insurers' profit                                                                                             |
| Everything else                                            | Research, buildings, public health, gifts, and small programs such as workers' compensation                                                                      |

The borders are judgement:

- **Dental plans** agree on fees with dentists, but count as buyers who can compare. They are about $1.50 of the $12.
- **Generic drugs** are compared by drugstore chains and drug plans more than by patients.
- **Medicaid's private plans** bargain with hospitals too. They count as posted, because the model has one price
  for all of Medicaid.
- **People without insurance** are few and often pay a price that nobody agreed to.
- **Dialysis** is counted together with drugs given in clinics, so a part of it stands under one seller by mistake.

The same file lists seven things that were bought in both years, with who sets their price. Their prices come from
the comparison of [1999](#the-simulated-1999) with today.

## Who can say no

`refuse.ts` goes through a year of hospital, doctor and drug care for everyone with private insurance, scaled like
the national totals. It marks the money for which the patient or the insurer cannot refuse the price, or gains
nothing by it. More than one reason can hold for the same dollar.

| Reason    | What counts                                                                                              | Tried instead                        |
| --------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Limit     | The patient's payments reach the plan's yearly limit, or the family's. Then all care of that year counts | Limits 30% lower and 40% higher      |
| Emergency | Emergency visits, ambulances and half of all hospital stays. Births are counted apart                    | 40% and 65% of stays                 |
| Maker     | Brand-name drugs, and what makers get for drugs given in hospitals and clinics                           | –                                    |
| Owner     | Hospital care where the owner has over 30% of the stays in the metro area, and all rural hospitals       | 25%, and 50% without rural hospitals |

- **The whole year counts for the first reason,** because by its end a cheaper place would have saved the patient
  nothing. During the year patients cannot be sure of that, so some may still look.
- **It rests on how unevenly spending falls on people.** Three [checks](#checks) test that against claims. The costliest
  tenth of members takes 68% of what employer plans spend on hospitals and doctors, and 70% to 72% in claims. And 15% pay
  over $2,400 a year themselves, against 12%, and 32% pay $1,000 or more, against 26%. So patients pay a little too much.
  With 17% of ordinary bills through the deductible instead of 24%, and copays a fifth lower, the payments come close to the
  claims. Then $43 of each $100 instead of $50 goes to people at their limit, and $63 instead of $67 to at least one
  reason.
- **What patients keep** is worked out by paying each bill again at a place that charges a fifth less. Many bills have a
  flat fee, so the patient saves nothing there either. Of each $100 saved on planned care they keep $6, and $11 if they
  stay below their limit. A study of leg scans finds $28. In an ordinary plan the model sends 24% of every hospital and
  test bill through the deductible, while real plans take some bills whole. That gives the right total, but too little
  for a single scan.
- **Room elsewhere** comes from the hospitals' reports: patients in beds, and free beds nearby if a hospital can fill
  85% of its beds. It is not among the reasons.

What happened when a buyer could say no is taken from published studies, listed in `params/evidence.json`. The model
does not use it.

## Who insurers work for

`insurers.ts` looks at private insurers as a business. The results are in
[FINDINGS.md](../FINDINGS.md#who-do-insurers-work-for).

- **What each kind of plan leaves them.** For six kinds of plan it lists the members, the claims and what insurers keep of
  them, and says who picks the insurer and who pays when a bill is higher. Three of the amounts are held against what KFF
  counts for each member. Plans for teeth are left out there, because KFF counts them apart.
- **What they have kept since 1960** comes from the national accounts: premiums less what private insurance paid for care.
- **If every hospital and doctor charges private plans 10% more or less,** the year runs again at those prices. What insurers
  keep and earn follows the claims.
- **If only one insurer gets prices 10% lower** and passes them on, its premium falls by the share of claims that goes to
  hospitals and doctors. From that follows how many more members it needs to keep as much money as before. How many it would
  win is worked out with published figures on how members react to a premium.
- **If workers picked their own insurer,** with their employer's money, prices in employer plans would go 70% of the way to
  those in plans that people buy for themselves (range 40% to 100%). Nobody would spend somebody else's money, so the 8% goes
  too. Insurers would keep 15% of premiums (range 10% to 18%). The result is shown in two parts, what care costs and what the
  plans cost to run. The worst case puts both numbers at the end where it saves least.

What the largest insurers earn from other companies they own is taken from their own reports. The model does not know these
companies, so it cannot say what splitting them up would bring.

## Insurance without employers

One policy ends insurance through jobs. Everybody who has private insurance or none buys a plan on an exchange. The results
are in [FINDINGS.md](../FINDINGS.md#what-if-nobody-got-insurance-through-a-job).

**The year itself** changes in three ways:

- **Prices.** All plans pay the same, 70% of the way from what employer plans pay today to what plans pay that people buy for
  themselves (range 40% to 100%), as if workers picked their insurer.
- **Care.** People keep the terms of the plan they have today. Whoever has none gets a plan that leaves little to pay, as when the
  uninsured are covered. In one version everybody gets the plan that people of the same income buy for themselves today.
- **Running costs.** Insurers keep 15% of premiums (range 10% to 18%). In one version it is 7.5% (6% to 10%), as in the plans that
  federal workers choose from, and in another 5%, as in Switzerland.

**Who pays** is worked out for each family in `premiums.ts`:

- **Today.** An employer pays one price for a single person and one for a family. The tax that nobody pays on that money
  follows the Treasury's table by income and adds up to its total. It holds federal income and payroll tax. Families with a plan
  of their own pay by age, and get today's help by income.
- **On the exchange.** Premiums have to bring in what the plans need. They follow age by the official curve, on which 64 costs three
  times as much as 21 and only three children under 21 count, and the part of the bills that the plan pays. In another version every
  adult pays the same and children are free.
- **The raise.** Employers pay out all that insurance costs them today. The tax on it equals today's tax break.
- **Help.** That tax and today's help are shared out again, so the government spends what it does now. Help by need sets the most
  that a family pays, as a share of its income above the poverty line, at the level that uses up the money. The other way gives
  everybody the same amount.

**What the running costs are for** is divided as insurers reported it for 2024 in plans that people buy for themselves: running
the plan, selling it, the fee for the exchange, profit, and taxes. The reports hold taxes and fees together. The exchange's fee
is estimated from states on HealthCare.gov where insurers neither gained nor lost, because there no tax on profit is due. The parts are
scaled to the 15% that the exchange keeps, and the Swiss parts to its 5%. So the parts of the gap add up to what the exchange
would save with Swiss running costs. Today's taxes and fees are the same share of the premium in plans that people buy, and 1.7%
in plans that employers buy from an insurer. Employers that pay the bills themselves pay none.

`exchange.ts` puts this together: what each step adds, who pays more by income and by age, what happens if the tenth stays
out that needs the least care for its age, and what it would cost if the members of Medicare, Medicaid and the military
joined. In that case plans pay for them what they pay for everybody, what they pay at the counter stays, and taxes pay their
premiums. It also runs this with a price for hospitals and doctors without a contract, at the usual level of the state or at
Medicare's.

## No contracts between insurers and hospitals

Another policy removes the contracts. Patients go where they like, and every plan pays the same for the same care. The results
are in [FINDINGS.md](../FINDINGS.md#what-if-any-plan-worked-at-any-hospital).

**Prices** no longer come from [bargaining](#prices). Each hospital starts from what private plans pay it on average today, and
so do the doctors of each area. That price then changes by the kind of care:

| Kind of care      | What belongs to it                                                                                                 | If patients pay or keep the difference | If plans pay every bill           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | --------------------------------- |
| It can be planned | Scans, lab tests, day surgery, procedures, and the half of hospital stays that does not begin in an emergency room | 0.85 times as much (0.75 to 0.95)      | 1.33 times as much (1.14 to 1.55) |
| Emergencies       | Emergency rooms, ambulances and the other half of stays                                                            | The usual price in the state           | The same                          |
| The rest          | Visits, births, infusions, therapy                                                                                 | As much as today (0.95 to 1.1)         | The same                          |

- **The rule for emergencies** holds every hospital to the average price of its state. Hospitals that take less today go all the
  way up to it, because patients who cannot choose give them no reason to stay below. The range starts at not going up at all.
- **Without the rule** hospitals ask for a third more in an emergency. The plan pays today's price and the patient owes the rest. It
  counts toward no deductible and no yearly limit. Patients who owe more use less care, as with any other bill.
- **The difference** goes to whoever pays the bill. The model does not send single patients to a cheaper hospital. The price falls
  for all, as if plans lowered their fixed amounts to what the care then costs.

**The open market** adds the [exchange above](#insurance-without-employers) and 7.5% for running the plans. `open.ts` takes one
step after another, and then the whole with one thing more or less. For its ranges all uncertain numbers go at once to the end
where they save least, and to the end where they save most. It also works out:

- **What travel could save,** as a ceiling. It is not part of any step. The share of care that members of traditional Medicare get
  outside their own region, 22%, moves to the quarter of the states with the lowest prices, and the trips cost nothing.
- **What plans cost without rules.** Adults are sorted into six groups, by age and by whether they have a lasting illness, and
  children are one more. Each group pays what its care costs and 7.5% on top. Everybody still buys, and nobody gets help.
- **Which hospitals gain,** in five groups of equal number, by what private plans pay them today compared with the average of their
  state.

**One price for all patients** is another way to protect those who cannot choose, in place of the rule for emergencies.
`oneprice.ts` lets every hospital name its price. The results are in
[FINDINGS.md](../FINDINGS.md#could-one-price-for-everybody-replace-the-limit).

- **What a hospital wants** is the price that leaves it the most over what one more patient costs. That cost is 31% of today's average
  private price. It knows what the others in its area ask. All hospitals choose in turn until none of them moves by more than 0.2% of
  the average price. In a few areas prices never rest, because one hospital undercuts another until it pays more to give up. There
  the average of the later rounds counts. Everywhere else they come to rest at the same point wherever they start.
- **Patients who can choose** go to a hospital in proportion to its size today, and less often the more it asks. How strongly they
  react is found by trial: a price for care that can be planned, and for that alone, has to come out at 0.85 on average, and one for
  the rest at 1. So nothing new is assumed about them. Another 22% go to other areas and pay the average of the state there. What a
  hospital loses to another one of the same owner is not lost.
- **Patients who cannot choose** come whatever it costs, and their plan pays the one price. No hospital gets more than 1.33 times what
  it gets today. `captivePull` says how far hospitals take advantage of them. The range goes from fully to half as much.
- **Dollars, not multiples.** Prices in the model are multiples of what Medicare pays. Medicare pays small rural hospitals their full
  cost, so the same multiple is more money there. Patients compare the money.
- **Each hospital's mix** of patients follows from how much of its work is for people who do not stay overnight. Its report shows
  nothing else about them.
- **Patients who move** take their care along, also in the hospitals' books. Doctors' offices and ambulances are treated as under the
  rule for emergencies.
- **Left out:** distances inside an area, surgery centers, and the reason why a hospital is cheap or expensive today.

## States with and without permits

`states.ts` compares 26 states and Washington, D.C., where a new general hospital needs a permit, with 21 states where
it does not. Minnesota, Nevada and Wisconsin are left out, because their rules fit neither group.

- **New hospitals** are numbers that first appear in the reports to Medicare from July 2016 to December 2023.
  Left out are hospitals of other kinds, those with fewer than 8 beds or 100 stays a year, and those that follow
  another hospital in the same town within 550 days with a similar number of beds, because that is mostly a
  sale. Stricter and looser rules give 9 to 17 with a permit and 50 to 92 without. Per head that is always five
  to six times as many. A second building under an old number does not show up.
- **Prices** come from RAND's claims, as they do in [the model](#prices). They are compared as they are, between
  hospitals alike, within the four regions of the Census Bureau, and across borders inside one metro area. States are
  the unit for the margins, because a permit law covers a whole state.
- **By lot.** Permits are also handed to states at random, 4,000 times for new hospitals and 300 times for
  prices, to see how often chance gives a difference as large.
- **No proof.** States with a permit lie more in the East and grow more slowly. What else they have in common cannot be
  told apart from the permit.

## Why the US pays more

The gap with eleven similar countries is split twice: by who sets the price, and by who receives the
money. The two lists describe the same dollars and must never be added.

Each factor (hospital prices, drug prices, staff pay, paperwork and so on) is switched from its US
value to its value abroad. The result depends on which one is switched first, so the model tries every
order and averages (a Shapley value). Values abroad are uncertain, so this is repeated 300 times with
values drawn from their ranges. The report shows the 10th to 90th percentile.

What stays unexplained is shown as its own line.

**Public prices abroad.** How far Medicare's prices are above those abroad depends on the care, so there are five numbers.

| Care                              | Price abroad where Medicare pays 1 |        Range | Where it comes from                                                     |
| --------------------------------- | ---------------------------------: | -----------: | ----------------------------------------------------------------------- |
| Hospital stay                     |                               0.66 | 0.50 to 0.80 | The middle of 28 kinds of stays [in Germany](#the-same-care-in-germany) |
| Operation without a night         |                               0.70 | 0.50 to 0.95 | Between two ways to count in Germany, 0.66 and 0.74                     |
| Scan, test or visit in a hospital |                               0.65 | 0.35 to 0.95 | Between Germany (0.4) and the Netherlands (0.8 to 1.0)                  |
| Emergency visit                   |                               0.45 | 0.15 to 0.85 | The average of Germany, the Netherlands, France and Australia           |
| Doctor's own fee                  |                               0.60 | 0.50 to 0.75 | Studies of doctors' fees. Germany comes to 0.59                         |

Which price a patient's care gets is decided by the kind of care. Drugs given in a hospital or clinic follow the prices of
drugs instead.

The countries are Australia, Austria, Belgium, Canada, France, Germany, Japan, the Netherlands, Sweden,
Switzerland and the United Kingdom.

## The same care in Germany

`germany.ts` lays what Medicare pays beside what German health plans pay for the same care in 2023. It does not affect
the picture of today. It is the ground for the [prices abroad](#why-the-us-pays-more) used above. The results are in
[FINDINGS.md](../FINDINGS.md#the-same-care-in-germany), all prices in
[REPORT.md](../results/REPORT.md#the-same-hospital-stay-in-the-united-states-and-in-germany), and `npm run sim --
germany` prints them.

- **Dollars.** A euro counts for what it buys a household: €0.694 buys as much as $1. By all goods of the economy it is
  €0.726, and at the bank €0.925.
- **A stay in the US** is the average that Medicare paid hospitals for each of its groups of patients, plus 13% for the
  doctors of an operation and 10% for those of an illness, who bill on their own.
- **A stay in Germany** is a weight for the group times a base rate, plus the days times what nursing costs in that
  group, plus €233 for the building, which the states pay. Doctors are included. The base rate is the one for the whole
  country, and each state's own may differ a little.
- **Matching.** Medicare has up to three levels for how sick a patient is, and Germany has its own. The mildest is
  matched with the mildest and the sickest with the sickest. Where several German groups fit, their average counts. The
  American number of patients at each level is used for both countries. No study says how well the two scales fit each
  other.
- **The middle** of all 28 kinds counts, not the average weighted by patients. Medicare's patients are old and often in
  the hospital for an illness. The gap is about everybody.
- **Care without a night** is compared the way patients usually get it in Germany. That is often a stay, or a visit to
  an office. Items come from the list of doctors' fees, with its points of October 2026 at the value of 2023. The 30
  services are weighted by what Medicare spends on them. They are two thirds of it, drugs aside.
- **An average stay, line by line.** American hospitals report their payroll in one sum, and the wage survey says how it
  is split. The German split is that of 2021, the last one printed, moved to what a stay cost in 2023.
- **Hours of work** are [counted as before](#what-care-is-made-of) in the US. In Germany they are the full-time workers
  of all hospitals, less the part for patients who go home the same day, at 2,035 paid hours a year each.
- **More people or more pay.** The difference in the number of workers for a stay, doctors aside and at the average pay
  of both countries, is what counts as more people. It compares the average worker, not the same job.
- **Spending per person** sorts the American bills and the German accounts into the same seven kinds of care. The way
  from one to the other has three steps: private plans pay Medicare's price, Medicare pays Germany's price, and people
  get the German amount of care. Only care in hospitals and doctors' offices is taken apart this way.

**Tests.** `test/germany.test.ts` holds prices that were put together here against prices that others found, such as the
one of a new knee in an international survey. It also checks that the kinds of care add up to the published totals of
both countries, and that the numbers in the table above follow from the comparison.

## The simulated 1999

1999 is a second country, built by the same code. `params/1999.json` lists 128 inputs that were different
then: ages, coverage, wages, prices, amounts of care, hospital payments and plan designs, in dollars of
that year. It has 279,000 people, each standing for 1,000, and its bills are matched to the national
accounts of 1999.

- **What stays as it is today:** how people respond to prices, the hospitals and what they report, the
  insurers, family structure and most illness rates. The first describes behavior. For the others no comparable
  1999 figures were at hand.
- **Comparisons** use the raw layer for prices and use, and the accounts for totals. A 1999 dollar counts
  as $1.83.
- **Ages.** Today's spending at each age is applied to the ages of 1999. Nothing else changes.
- **Private prices.** Private hospital payments of 2023 are set back to the ratio to Medicare of 1999. The
  difference is the part of the growth that comes from private prices alone. The report gives it twice:
  with the ratio of 2023 from insurance claims, and with the lower one from the hospital association's survey.
- **A price is what one stay, visit or prescription costs.** The model cannot separate a higher price
  from more treatment per stay.

The report holds the simulated 1999 against 27 numbers recorded at the time. Nothing was set to hit 12 of
them.

## Why spending grew since 1999

`growth.ts` splits the rise in spending per person into causes that add up, and then tries four ways back. All
amounts are in 2023 dollars.

**One table for each year.** People are sorted into 18 age groups, by whether they have obesity, diabetes, both or
neither, and by eight kinds of insurance. For each group the table has the number of people, the care they need, the
part of it they go and get, and the price. The price has two parts: what Medicare pays, and how many times that is paid.

**Switches.** Seven parts of the table are switched from 1999 to 2023:

| Switch                                | What changes                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- |
| People are older                      | The number of people in each age group                                                              |
| More people have obesity and diabetes | How common both are at each age                                                                     |
| More people are insured               | Who has which insurance, and how much of the care they need it lets them get                        |
| More care, or costlier care           | Need at a given age and state of health, Medicare's prices, and what each plan pays except as below |
| Newer drugs at higher prices          | The same for drugs, whether from a pharmacy or given in a hospital or clinic                        |
| Private plans pay more                | How many times Medicare's price private plans pay hospitals and doctors                             |
| Not explained                         | How far the bills fall short of the national accounts                                               |

They are switched in all 5,040 orders, and each gets the average of what it adds (its Shapley value, as in [why the US
pays more](#why-the-us-pays-more)). So no cause gains by its place in the list, and a dollar that two of them bring about
together is shared. Two more causes, running the insurance and public health, research and buildings, are read off the
national accounts.

- **Need, use and price cannot always be told apart.** For doctors the services of both years are counted in different
  units. So more care and costlier care are one cause.
- **Being sick is kept apart from being insured.** People on Medicaid are often sicker than others of their age. When more
  people join it in the table, they do not become sicker. They only get more or less of what they need.
- **An illness counts for its own cost.** Simulated people with diabetes or obesity are often ill in other ways too. So
  what they cost more than others of their age is set to what two studies found, $12,517 and $2,218 a year. For
  diabetes that is 1.2 times what the simulated people cost more, for obesity 0.3 times.
- **Groups with fewer than 20 simulated people** use the numbers of the next age group.

**How sure.** The split is repeated with ten other readings of the numbers, one at a time: lower and higher private
prices for hospitals and for doctors today, higher ones for hospitals in 1999, lower and higher costs of the two
illnesses, patients who respond less or more to prices, and other random people. These runs use 100,000 people. The range
is how far they move a cause.

**What could be turned back.** Today's spending is worked out again with one cause as in 1999, and then with four of
them at once: drugs, private prices, the cost of insurance, and obesity and diabetes. This differs a little from the
cause's part of the rise, because causes strengthen each other.

**The four ways** combine [levers](#levers) and run like any policy, with one step added at a time.

| Step | Let the market work                                                                                                    | Limit prices by law                                                                                                                        | One public plan                                | If competition were perfect                                                                     |
| ---- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1    | Insurance for big bills only, and every repair to the market                                                           | The 1.5 × cap, the same price in clinics and offices, a 1.1 × cap on doctor fees, no extra Medicare Advantage payments, malpractice reform | One public plan                                | A perfect market for private patients, no extra Medicare Advantage payments, malpractice reform |
| 2    | The same care with less, in every way at once. 74% of what providers save reaches payers, as in private Medicare plans | The same                                                                                                                                   | The same                                       | The same                                                                                        |
| 3    | A quarter less low-value care                                                                                          | The same                                                                                                                                   | The same                                       | The same                                                                                        |
| 4    | Brand prices at the level of other countries                                                                           | The same                                                                                                                                   | The same, instead of the plan's own drug price | The same                                                                                        |
| 5    | A fifth less chronic illness                                                                                           | The same                                                                                                                                   | The same                                       | The same                                                                                        |

Billing work that the first step already saves is not saved again by the second. The last line of each way is run twice
more with every assumption at the end where it saves least, and where it saves most.

**Years until the share is back.** The economy grew by 1.1% a year per person after inflation from 1999 to 2023. If
spending per person only follows prices from now on, its share falls by that much a year.

## What simple care has to cost

`clinic.ts` adds up a small walk-in clinic: one person who sees patients, one medical assistant and two
rooms, open eight hours a day and 250 days a year. Readers can run it on
[the page](../explorer/index.html).

```
cost of a visit = (clinician + assistant + shop, for a day) / visits a day + supplies + billing
```

- **Pay** is the average for the job in the federal wage survey, plus benefits, over the 1,840 hours a
  full-time employee is there. A day costs $793 for a nurse practitioner, $1,256 for a family doctor and $268
  for a medical assistant.
- **Shop** is rent, equipment, software, cleaning, liability and management. It is an assumption: $320 a day,
  or $80,000 a year (range $50,000 to $150,000).
- **Visits a day** are the 32 quarter hours times the share of the day in use. A check-up or a small procedure
  takes two quarter hours.
- **Supplies** are $5. Blood tests ($18) or a sterile kit ($30) come on top.
- **Billing** an insurer takes 13 minutes of staff time, or $20.49. Patients who pay cash cause none.
- **An assistant with software** has a fifth of a nurse practitioner on call. The law does not allow this
  today. It shows how far technology could lower the cost.

None of this affects the picture of today. It sets the price in the policy that pays simple care what it has
to cost, and it divides what quick clinics take in among the people who work there.

## What care is made of

`basics.ts` builds nine services from the bottom up, sorts all health spending by what it is for, and works out what
the same care could do without. The first two do not affect the picture of today. The results are in
[FINDINGS.md](../FINDINGS.md#what-care-is-made-of), and all tables in
[REPORT.md](../results/REPORT.md#what-a-service-takes-and-what-it-costs).

```
the care itself = minutes with the patient × pay for a minute
                + things × what it costs to make them + use of rooms and machines
work around it  = minutes before and after × pay for a minute
```

- **Pay for a minute** is the average for the job in the federal wage survey, plus benefits: 20% for doctors and 42% for
  everyone else. Doctors work 2,240 hours a year, which is 48.6 a week
  ([Goldman and Barnett](https://pubmed.ncbi.nlm.nih.gov/36534376/)), and everyone else is there for 1,840. A family doctor
  comes to $2.20 a minute and a nurse to $1.23.
- **Minutes** follow one rule. What somebody timed comes first, Medicare's lists fill in what nobody timed, and judgement is
  left for dialysis and for an hour of therapy after a knee operation. The table shows which is which.
- **Each day on a ward** adds 6.2 hours of a nurse and 2.4 of an aide. That is all the time they are paid for. In studies that
  watched them, they were with patients 31% and 42% of it. The rest counts as work around the care.
- **Things** cost their makers a share of the price: 24% for brand drugs, 50% for generics, 34% for artificial joints and 35%
  for other supplies.
- **Rooms and machines** count equipment, power and upkeep. The building is not in the price of an operating room.
- **The rest of the price** comes in four parts: the work around the care, what makers and sellers add to the things,
  everything else that Medicare's price covers, and what private plans pay on top of Medicare's price.

| Service    | Timed by somebody                                                        | From Medicare's lists                                           |
| ---------- | ------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Visit      | the doctor, 982 visits in Texas                                          | the assistant, supplies, the exam room                          |
| Blood test | drawing the blood and the lab, in Quebec                                 | –                                                               |
| X-ray      | technician and radiologist, X-rays of the leg                            | how much of the technician's time is with the patient, supplies |
| MRI scan   | how long doctors take to read a scan, compared with the list             | the technician, the scanner, supplies                           |
| Cataract   | everybody in the operating room and the nurses, 13,904 operations        | the surgeon before and after, the visits, the surgeon's office  |
| Knee       | staff and operating room, 1,795 operations                               | the surgeon, the visits, the surgeon's office                   |
| Birth      | the nurse and pain relief, 23 births in Australia, where midwives do it  | the obstetrician                                                |
| Dialysis   | – (the minutes are judgement, the costs come from the centers' accounts) | –                                                               |
| Ozempic    | no work is counted, only making the drug                                 | –                                                               |

**Medicare's lists** are the files behind its fees for doctors in 2026: the minutes of the doctor, and the staff, supplies and
machines in the doctor's office, for 7,178 services. A committee of the American Medical Association proposes most of it, and
Medicare decides. `derive-recipes.ts` keeps only what the nine services need, in `data/recipes.json`. The lists have no blood
tests, drugs or dialysis sessions, and of an operation in a hospital only the surgeon's part. The minutes are those before the
2.5% that Medicare took off for 2026. They are used as they are, with
two changes:

- **Reading a scan** counts 9.4 minutes instead of 20, because the list is 2.13 times as long as the time doctors took. The
  minutes before and after it are cut the same way.
- **Visits after an operation** count 0.39 each, because that is how many of them take place.

**The list against the clock** divides the minutes on Medicare's list by those somebody timed, for seven kinds of work. It
only compares, and changes no price in the model.

**What a scanner costs at another pace.** The scanner on Medicare's list costs $1.56 million. Its price, interest and upkeep come
to about $454,000 a year, however many scans it makes. That is divided by the scans of a year.

**All spending by purpose.** Each provider's income is split by who gets it, as [above](#where-the-money-goes). The pay of
those who treat patients is split again by their working day: with patients, on records, everything else. What is paid for
drugs and supplies is split into making them and the rest, and pharmacies and wholesalers count toward the rest. The
ranges put all shares of the working day, and all costs of making goods, at their low end and then at their high end.

**A day in the hospital.** The 5.7 million jobs in general hospitals, at 1,840 hours a year each, are divided by 363 million
patient days. Care without a night in the hospital counts as days, by its share of what the hospital charges. Doctors
with a practice of their own are not among these jobs.

**The same care with less.** Each way takes a share away from what a provider spends on somebody. The care stays the same.

| Way                              | What is no longer needed                                                                                     | Range      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------- |
| Records as short as abroad       | 34.5% of the time on records, for everybody who treats patients                                              | 10% to 50% |
| Offices as lean as Dutch ones    | 21.7% of office work, and in hospitals the same share of the office work they buy from other firms           | 10% to 51% |
| Fuller hospitals                 | 4.5% of the cost of hospitals. Supplies stay, because they follow the patients                               | 2% to 6.5% |
| Day surgery done the focused way | 12% of what day surgery costs hospitals, supplies aside                                                      | 0 to 25%   |
| Better buying                    | 12% of the price of supplies                                                                                 | 3% to 30%  |
| Software that writes the notes   | 2.8% of doctors' and 2.5% of nurses' working time. It is part of shorter records, so it is not counted twice | 0 to 4.5%  |

Taken together, each way gets its share of what the others have left. [A quarter](#where-the-money-goes) of the saving
reaches payers, as with billing. In the repaired market it is 74%, and one set of billing rules is left out there, because it
is part of leaner offices.

**Why 4.5% for fuller hospitals.** `follow.ts` compares hospitals with themselves over two to seven years. Where care grew
by 1%, spending grew by 0.62% to 0.72%. Going from 65% to 80% of beds in use would then save 6.5%. Hospitals that are full in
any one year are only 2.6% cheaper than others. The value lies in between.

**Tests.** `test/basics.test.ts` holds the recipes against studies that measured the cost of an X-ray, an MRI scan and the staff
around a knee operation. They have to come within a quarter, counted the same way. It also checks that the purposes add up to
all spending, that nobody saves more than there is, and that every dollar saved is taken from somebody.

## Levers

Each lever changes one or more rules in `policy.ts`, and the whole year runs again.

| Lever                                                                             | What changes in the model                                                                                                                                                                          | What is not counted                                                                                                                                                         |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cap on hospital prices (2 or 1.5 times Medicare's)                                | No private price above the cap                                                                                                                                                                     | Hospitals raising prices that sit below the cap                                                                                                                             |
| Cap for a hospital without a contract                                             | Prices above the cap move 90% of the way to it                                                                                                                                                     | The same                                                                                                                                                                    |
| Usual price for a hospital without a contract                                     | Prices above the state's average move 90% of the way to it                                                                                                                                         | Cheaper hospitals raising their prices                                                                                                                                      |
| No official prices                                                                | Medicare pays hospitals and doctors the average private price of each service                                                                                                                      | Private prices moving once Medicare's are gone                                                                                                                              |
| Cap on doctor fees                                                                | No private fee above the cap                                                                                                                                                                       | Doctors seeing fewer or more patients                                                                                                                                       |
| Same hospital price for every payer                                               | One hospital price that keeps total hospital revenue                                                                                                                                               | Hospitals treating Medicaid patients more willingly                                                                                                                         |
| Same price in a clinic or an office                                               | Eligible hospital outpatient care is paid the office price                                                                                                                                         | Hospitals closing clinics                                                                                                                                                   |
| Break up hospital systems                                                         | No system bargains with more than 30% of its market                                                                                                                                                | Mergers it would prevent                                                                                                                                                    |
| Ban contracts that keep insurers from saying no                                   | Private prices fall by a quarter of what the White House expects                                                                                                                                   | Mergers and other ways around it                                                                                                                                            |
| Insurers as careful for employers                                                 | Plans that employers fund themselves no longer pay 8% more than other private plans at the same hospital                                                                                           | What insurers would charge for it                                                                                                                                           |
| Workers choose their own insurer                                                  | Prices in employer plans go 70% of the way to those in plans that people buy for themselves, the 8% goes as well, and the plans cost more to run                                                   | Fewer hospitals and doctors to choose from, what a free choice is worth                                                                                                     |
| Make every price public                                                           | Buyers' dependence falls 0.8%, as CBO expects                                                                                                                                                      | Hospitals learning what rivals charge                                                                                                                                       |
| Patients shop                                                                     | Private prices of scans, lab tests, day surgery and procedures fall 15%                                                                                                                            | Hospitals raising other prices, bills for patients                                                                                                                          |
| Measured doctor fees                                                              | On Medicare's list visits gain 10%. The rest loses 9% so the total stays the same                                                                                                                  | More doctors choosing primary care                                                                                                                                          |
| Cut fees that are too high                                                        | On Medicare's list procedures, scans and tests lose 10%                                                                                                                                            | Doctors turning Medicare patients away                                                                                                                                      |
| No official doctor fees                                                           | Medicare pays doctors the average private price of each service                                                                                                                                    | Private prices moving once Medicare's list is gone                                                                                                                          |
| 10% more doctors and nurse practitioners                                          | Private doctor fees fall 5%, a guess                                                                                                                                                               | Extra visits, shorter waits                                                                                                                                                 |
| Quick clinics                                                                     | Visits for simple problems move to clinics that are a third cheaper, and 58% of the clinics' visits are extra                                                                                      | Doctors filling the time they gain                                                                                                                                          |
| Wider roles for nurses and pharmacists                                            | A quarter of visits to doctors are paid 85% of the fee                                                                                                                                             | The same, and whether enough nurses can be found                                                                                                                            |
| Simple care at cost                                                               | Nobody pays more for the simple part of care than it has to cost                                                                                                                                   | How to get there, hospitals raising other prices                                                                                                                            |
| Brand-name drug prices                                                            | Net prices move to, or halfway to, those abroad                                                                                                                                                    | Fewer new drugs, higher prices abroad                                                                                                                                       |
| Medicare bargains for all brand-name drugs                                        | Medicare pays 40% less for them                                                                                                                                                                    | Higher prices for private plans                                                                                                                                             |
| One set of billing rules                                                          | A quarter of provider billing work disappears, and a quarter of what that saves reaches payers                                                                                                     | The cost of changing over                                                                                                                                                   |
| Software writes the notes                                                         | Doctors need 2.8% and nurses 2.5% less time for the same care, and a quarter of what that saves reaches payers                                                                                     | More visits in the time it frees, which is what happened in the study                                                                                                       |
| Shorter records, leaner offices, fuller hospitals, focused surgery, better buying | [Providers need less](#what-care-is-made-of) for the same care. The same quarter reaches payers                                                                                                    | The change itself, longer trips, fewer hospitals to choose from                                                                                                             |
| The same care with less, all at once                                              | All of them except the software                                                                                                                                                                    | The same                                                                                                                                                                    |
| No extra payments to private Medicare plans                                       | Plans absorb part of the cut and members pay the rest                                                                                                                                              | Members moving back to traditional Medicare                                                                                                                                 |
| Higher deductibles                                                                | Employer deductibles rise by half                                                                                                                                                                  | Harm from skipped care                                                                                                                                                      |
| Limit the tax break                                                               | Employer deductibles rise by about a third                                                                                                                                                         | The extra tax revenue                                                                                                                                                       |
| Yearly limit that follows income                                                  | Families with a private plan pay at most 7.5% of their income a year                                                                                                                               | What it costs to check incomes                                                                                                                                              |
| Half of every bill                                                                | The same, and patients pay half of every bill until then. Below 1.5 times the poverty line they pay nothing                                                                                        | Harm from skipped care                                                                                                                                                      |
| Less low-value care                                                               | A quarter of care judged of little value stops                                                                                                                                                     | Which care that is, in practice                                                                                                                                             |
| Less chronic disease                                                              | A fifth fewer people have obesity, diabetes, high blood pressure or heart disease                                                                                                                  | The cost of getting there, longer lives                                                                                                                                     |
| Limit what courts award for malpractice                                           | 0.5% less hospital and doctor care, lower liability costs                                                                                                                                          | Effects on safety                                                                                                                                                           |
| Cover the uninsured                                                               | A private plan with low cost sharing, paid for by taxes                                                                                                                                            | People switching from employer plans                                                                                                                                        |
| No insurance through a job                                                        | [Everybody with private insurance or none](#insurance-without-employers) has to buy a plan on an exchange. Employers pay out what insurance costs them                                             | State income tax on the raises, higher pensions later, people who ignore the duty to buy, what a free choice is worth                                                       |
| Medicaid pays doctors what Medicare pays                                          | Doctors get Medicare's price for Medicaid patients                                                                                                                                                 | Better access for them, and less for others                                                                                                                                 |
| Insurance for big bills only                                                      | [One plan](#one-year) for everybody with private insurance or none                                                                                                                                 | Harm from skipped care, extra insurance for small bills, the change itself                                                                                                  |
| Every repair to the market                                                        | Fourteen of the rows above at once: none of them sets a price by law                                                                                                                               | Easier entry for new hospitals, shorter patents                                                                                                                             |
| Every way to say no                                                               | Broken-up systems, free contracts, public prices, careful insurers, workers who choose their insurer, patients who shop, the limit of 7.5% and the usual price without a contract, all at once     | The same                                                                                                                                                                    |
| An open market                                                                    | [No contracts](#no-contracts-between-insurers-and-hospitals), and everybody with private insurance or none buys a plan on one exchange that costs as little to run as the plans of federal workers | Patients who go to more expensive hospitals if plans pay every bill, the time it takes to compare prices, what a free choice of doctors is worth, savings on contract talks |
| Big bills only, with every repair                                                 | The plan for big bills, every repair except the limited tax break, which would have nothing left to limit, and the usual price without a contract                                                  | The same, and extra insurance                                                                                                                                               |
| The same care with less, repaired market                                          | Every repair except the billing rules, and 74% of what providers save reaches payers, Medicare and Medicaid included                                                                               | The same, and how to get there                                                                                                                                              |
| A perfect market                                                                  | Private plans pay hospitals at most their average cost (1.13 × Medicare) and doctors at most Medicare's price                                                                                      | How to get there, costs that would fall further                                                                                                                             |
| One public plan                                                                   | Everyone pays the same prices, and patients pay 5% of each bill                                                                                                                                    | How taxes would be designed, the transition                                                                                                                                 |

**How much care people get.** Every lever reports this in two numbers, with all care added up at Medicare's prices:

- **The first** is what the savings are based on. Patients respond to what they pay, as [above](#care), and hospitals and
  doctors treat everybody who comes.
- **The second** also lets hospitals and doctors do 1% less for every 1% less in pay for the same care, or 1% more for 1% more
  (range none to 1.5%), with growth of at most 6%. What a policy spares them does not count as less pay. Neither does work that
  others take over. This number changes none of the savings.

Nobody knows the right size of the second effect. White found that people under 65 had about 5% fewer hospital stays after
Medicare had cut its price by 10% ([White](https://www.rand.org/pubs/external_publications/EP51825.html)). Medicare brings
hospitals less than half of their income, so that is a little over 1% for each 1% of all their income. For doctors a study
found 1.5% ([Clemens and Gottlieb](https://ideas.repec.org/a/aea/aecrev/v104y2014i4p1320-49.html)). In Oregon a cap for one
large plan changed nothing that could be measured ([Brown University](https://sph.brown.edu/news/2025-12-02/hospital-price-caps)).

**Doctor fees.** Medicare's list covers visits, procedures, therapy and scans. Lab tests have a list of
their own and count for about a third of all tests. Private fees follow a change in Medicare's for 85%
(range 55% to 100%). By how much the values are wrong is not known, so both fee levers use the 10% that
MedPAC takes as its example (range 5% to 20%). In the central case doctors do as much as today.
The range runs from doctors making up 30% of a cut with more care to 1.5% less care for every 1% cut.

**Shopping.** The 15% is set so that private plans save close to 5% of what they pay for care, the
published estimate for paying one set price wherever care can be planned.

**The market.** The fourteen repairs are: break up hospital systems, free contracts, public prices, careful insurers,
workers who choose their insurer, patients who shop, 10% more doctors and nurse practitioners, measured doctor fees, quick clinics, wider roles, one set of
billing rules, no extra payments to private Medicare plans, a limited tax break and limits on what courts award for
malpractice. Together they save a little less than one by one, because careful insurers and workers who choose both take away
the same 8%. It comes from claims in Massachusetts
([Craig et al.](https://sites.bu.edu/tpri/2022/04/26/how-important-is-price-variation-between-health-insurers/)).

**Workers who choose.** At eight hospitals the same insurer paid 11% less for plans that people buy than for its employer
plans. That alone is 0.4 of the gap for care without a night and 0.85 for stays. The rest of the gap comes from cheaper
insurers and from leaving hospitals out, which workers may accept less often. So 70% of the gap is a judgement. What the plans
cost to run is what insurers kept of plans that people bought in 2024
([KFF](https://www.kff.org/medicare/health-insurer-financial-performance/)). The repair and the plan for big bills work
together: people who pick the insurer of that plan bring its prices down the same way.
In the perfect market hospitals still lose money on Medicare patients, and their costs fall only as far as under
other cuts.

**Simple care.** What moves to quick clinics are visits for ten simple problems such as sore throats, bladder
infections and vaccinations: 30% of children's and 13% of adults' primary-care visits, and 12% of emergency
visits. A clinic is paid 66% of what the same payer pays a doctor (range 60% to 77%). For every 42 visits that
move, 58 are added (range none to 98). The emergency visits that move are the cheap ones, so the rest cost
more on average. What a clinic takes in is divided among the nurse practitioner, the assistant, billing,
supplies and the shop as in the [clinic above](#what-simple-care-has-to-cost).

Simple care at cost is a ceiling, not a policy. It covers all visits that could move to a quick clinic, all
check-ups, 70% of tests in offices and labs, 42% of hospital tests, 40% of office procedures and 26% of day
surgery. For visits the cost is that of a clinic with three quarters of the day in use that takes cash. For
the rest it is 0.75, 0.5, 0.8 and 0.4 times Medicare's price. These shares and costs are judgement, based on
prices at independent labs, on what hospitals are paid more than offices, and on one study of wrist
operations (range 0.6 to 1.3 times the shares).

The public plan pays hospitals their average cost (1.13 × Medicare) and doctors 1.07 × Medicare. Brand
drugs cost 38% less than private plans pay today, overhead is 2.5% of claims, and care can grow by at most
6%. The moderate package combines the 2 × cap, the same price in clinics and offices, one set of billing
rules, brand-name drug prices halfway, no extra payments to private Medicare plans and less low-value care. The
strong package uses the 1.5 × cap, a 1.1 × cap on doctor fees and brand-name drug prices at the level abroad, and
covers the uninsured.

A study finds that raising Medicaid's fees does improve access, partly at the expense of privately
insured patients ([Alexander and Schnell](https://www.nber.org/papers/w26095)).

## Ranges

The range of a lever shows how far its answer moves when one uncertain number at a time goes to its low
and high end.

- Six assumptions about today rebuild the whole country: how much more private plans pay hospitals, how much
  more they pay doctors, how strongly patients respond to price, how fast they cut back once they pay most of
  the bill, how much market share raises prices, and how much more hospitals get when the employer pays the
  bills.
- Forty-seven others matter only once a lever is pulled.
- Two more runs with other random people show the effect of chance.
- **Every repair to the market at once** rests on many numbers, and so do every way to say no, the open market, and the
  repairs together with insurance for big bills only or with the same care with less. Moving one at a time would say too little. Two more runs set all
  of them to the end where the repairs save least, and to the end where they save most. Two numbers stay in the
  middle: how far visits are underpaid, and how closely private fees follow Medicare's. They decide who gets a
  doctor's dollar more than how many dollars there are, and their extremes multiply.

These side runs use 100,000 people. Their job is to measure differences. A range does not cover several
things being wrong at once, or a mechanism the model does not have.

## Checks

`validate.ts` compares the model with published numbers. It says for each one how much a match proves.

- **Held out:** nothing was set to hit it. This is the real test.
- **Trial repeated:** the model goes through the RAND experiment or Oregon's Medicaid lottery again.
  Both trials also helped to set an input, so this is weaker.
- **Tuned:** an input was set to hit it. A match proves little.

A result within 5% of the published range is a match, within 20% is close, and anything further is a
miss. Misses are shown as prominently as matches.

## The town and the money map

**The town** has 1,000 residents in 498 homes, or 468 in 1999. They are households from the simulated country,
chosen so that together they match it in age, coverage, work, visits and spending. Their year comes from the
same code as the national totals. The page lays out each resident's visits over 365 days, sends a bill after
each visit, and moves the rest of the money in $500 coins. Buildings show their money by volume.

The town has its share of the country's health jobs. The model does not know who works where, so each
job goes to the working resident whose income fits it best.

A quick clinic stands between the doctors and the pharmacy only when a policy opens it. The same residents
then go there for some of their visits, and a few of them more often.

The town of 1999 is a different set of 1,000 people, shown in today's dollars. Outlines mark the size of
today's buildings. Policies and the money map only exist for today.

**The money map** shows the whole country. Each dot is a fixed amount of money, visits or jobs, and
follows one route from a household to whoever receives it in the end. Any box can be opened to see the
insurers or services inside.

## Limits

**Known misses**

- Claims-based prices and visits explain only 66% of what private insurers paid doctors.
- Private hospital prices are 2.2 to 2.5 times Medicare in claims data but about 1.7 in the hospital
  association's survey, which unpaid bills pull down. Hospitals' yearly reports allow 1.8 to 2.6. The model uses
  2.21. Savings from every price lever grow and shrink with this number.
- RAND reports that an owner's share of local beds explains 18% of the differences in price. Its own
  numbers give 2% here. If RAND is right, the harm from mergers may be understated.
- MedPAC finds that hospitals under financial pressure hold their costs down and lose less on Medicare
  patients. Here a low surplus means high costs, so they lose more.
- More members of employer plans pay $1,000 or more a year themselves (32%) than claims show (26%), and more pay over $2,400
  (15% against 12%).
- In Oregon's lottery, hospital stays grew more and spending grew less than the model expects.
- Patients pay hospitals $84 billion in the model and $37 billion in the national accounts, which count
  these payments differently. The difference is scaled away.
- More people have ten or more doctor visits than surveys show.
- Traditional Medicare pays doctors about a third more for services on its list than MedPAC counts,
  because every line follows the national accounts. Savings from lower fees grow with it.
- In 1999, Medicaid's bills reach 77% of what it paid, too many people between 45 and 64 are uninsured,
  and there are 28 emergency visits per 100 people where 38 were counted.

**Entered from memory, not looked up again**

- Census counts by age and sex, rounded, and the distribution of income around the poverty line
- Part of the head counts by coverage under 65
- Tax rates by income: federal from CBO's tables, state from ITEP's
- The cost of marketplace credits (CBO)
- Billing work as a share of provider revenue (Jiwani et al.)
- The effect of malpractice reform (CBO, 2009)
- MedPAC's estimate for paying clinics and offices the same
- Premiums that governments pay as employers, used only in checks

**Judgement rather than data**

- Pay and use abroad rest on a few published comparisons, blended by judgement. Prices abroad rest on Germany, with a few from the
  Netherlands, France and Australia. Nothing as detailed was found for the other seven countries.
- So is which American patients are as sick as which German ones. Depending on it, a German stay costs between 0.47 and 0.76 of
  what Medicare pays.
- How much care each hospital gives rests on five estimates (see
  [above](#how-much-care-a-hospital-gives)).
- How far a price from claims can be trusted, and what a small sample is.
- Ceilings on yearly use, the 80% of emergency and hospital use that stays when coverage changes, and
  who carries a cut in doctor fees are assumptions.
- So is how far Medicare's list of doctor fees is off.
- So is who sets a price, where several have a say, and that repairs to the market add up when made together.
- So is when an owner is too large to refuse, and how many stays are emergencies.
- So is how far prices fall when patients keep more of a saving, and which official estimate of free contracts to
  believe.
- So is how far prices fall when workers pick their own insurer, and that they would put up with plans that leave hospitals
  out. An exchange for everybody rests on the same numbers, and on employers paying out all of the money.
- So is what visits and births would cost if insurers had no contracts, how far cheap hospitals would go up to a limit for
  emergencies, and that doctors would ask for as much more as hospitals if plans paid every bill.
- So are the overhead of one plan for big bills, the billing work it saves, and how patients act who pay more than the RAND
  experiment tested.
- How much of a saving in billing reaches payers is read off what came back of extra costs, one hospital at a
  time. If all save at once, more of it may.
- So are the rent, equipment and management of a small clinic, how long its visits take, and how much of each
  service is simple.
- So are the working day of therapists, technicians and dentists, the time a dialysis session takes, and the
  cost of a bed on a ward.
- One Australian price and the material of a German cataract operation were read in search results only, not at the source.
- Medicare's lists of minutes, staff and machines rest on surveys among doctors, not on measurements. Where nobody timed the
  work, they are the only source.
- How much less hospitals and doctors would do for less pay is a judgement between studies that disagree.
- How much of a saving would reach payers in a market that works is taken from private Medicare plans. Nobody has measured it
  for hospitals.
- The split of the rise since 1999 knows two illnesses that became more common, obesity and diabetes. Where others became
  rarer, that shows up as less care for the same person.
- The four ways back add up what studies found one change at a time. Nobody has seen them together.
- 73 of the 128 inputs for 1999 are estimates, and half of those rest on judgement: drugs by class,
  copays, plans that people bought themselves, and prices of therapy, infusions and home health. They
  decide who used what at which price. The totals come from the accounts.

**Left out**

- Health outcomes, waiting, quality and fairness
- New drugs and treatments, and how prices affect them
- The years between today and the settled result, and the cost of getting there
- Politics, and how companies would respond in ways not listed above
- Detail inside veterans' care and other programs, which are copied from the accounts
- Hospitals for one kind of need, such as psychiatric or rehabilitation care. Their patients count toward the
  general hospitals
- Doctors who own their practice and pharmacy staff, in the count of jobs
- Medicaid's payment of Medicare premiums for people in both programs

**In the pictures**

- Visit times, the length of hospital stays, how often a home aide comes and which resident holds which
  job are drawn for illustration.
- When a policy is chosen, the amounts shown for one resident stay at today's level.
- Where a policy pushes providers into a loss, the last column of the money map can add up to about 1.5%
  more than the first. The loss is covered from reserves.

## Changing the model

```bash
npm run sim -- validate --agents 50000   # a quick look, a few seconds
npm run sim -- all                       # everything, about four minutes
npm test                                 # includes the simulator's own tests
npm run sim:check                        # types
```

- **A number:** edit it in `params/`, with its source and label. Then run `calibrate`, because the saved
  correction factors belong to the old numbers, and `all`.
- **A source:** add it to `params/sources.json`. The tests fail for a source nobody cites and for an
  input the model never reads.
- **A lever:** add the rule to `Policy` in `src/policy.ts`, apply it where the price or the use is
  decided (`prices.ts`, `year.ts`), and list it in `allLevers` in `src/levers.ts`. If it rests on an
  uncertain number, add that to `src/sensitivity.ts`.
- **A check:** put the published value in `params/evidence.json` and compare it in `src/validate.ts`.
  Label it honestly as held out, trial or tuned.
- **The page:** `explorer/index.html` holds the text and `explorer/chapters.js` the way around it. Each chapter is an
  `article` with a title, a short answer (`class="answer"`) and sections with an `id`. The contents, the short answers on
  the first page and the links at the end of a chapter are made from these. A new chapter also needs a link in `#bar`.
  Numbers come from the results: write `<span data-n="name"></span>` and give `name` its value in `explorer/sections.js`.
  A word that readers may not know becomes a `class="term"` button, with its explanation in the list of words in the last
  chapter. The tests fail for a link, a number or a word that leads nowhere.
- **Another year:** add it to `YEARS` in `scripts/derive-nhe.ts` for the accounts, then list the inputs
  that were different, as `params/1999.json` does.

To rebuild the files in `data/`, download the CMS and BLS tables listed in the
[main README](../../README.md#sources-and-reproducibility), then run `npm run sim:derive:nhe`,
`npm run sim:derive:labor` and `npm run sim:derive:hospitals`. The last one only needs the hospital reports of
2022 and 2023.

For what the services take, download the two lists behind Medicare's fees for 2026, of
[staff, supplies and machines](https://www.cms.gov/files/zip/cy-2026-pfs-final-rule-direct-pe-inputs.zip) and of
[doctors' minutes](https://www.cms.gov/files/zip/cy-2026-pfs-final-rule-physician-work-time-updated-01-08-2026.zip), and unpack
them to `references/cms-pfs-2026-direct-pe/files/` and `references/cms-pfs-2026-work-time/files/`. Then run
`npm run sim:derive:recipes` and `all`. The names of the services in these files belong to the American Medical Association,
so only sums are saved.

For real prices and owners, download the "Supplemental Material Annex" from [RAND's
page](https://www.rand.org/pubs/research_reports/RRA1144-2-v2.html) in a browser and unpack it to
`references/rand_hospital_prices/`. Then run `npm run sim:derive:rand`, `calibrate` and `all`. RAND allows
noncommercial use but no posting, so keep `data/rand.json` and `explorer/rand.js` on your computer. The
page shows a hospital's price and owner only if `rand.js` lies next to it.

To follow hospitals over the years again, you also need the reports of all years from 2015 to 2024 and the
"Supplemental Materials" of RAND's [round 3](https://www.rand.org/pubs/research_reports/RR4394.html) and
[round 4](https://www.rand.org/pubs/research_reports/RRA1144-1.html). Then run
`npm run sim:derive:over-time` and `all`. Only averages are saved, and raises counted by state from the
public reports, so `data/over-time.json` can be shared. The same yearly reports, without RAND, give the list of
new hospitals with `npm run sim:derive:openings`.
