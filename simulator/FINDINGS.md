# Why American health care costs so much

What the simulator says, how sure it is, and what could change the answer. All figures are for 2023
unless another year is named.
The full tables are in [REPORT.md](results/REPORT.md) and the method is in
[MODEL.md](docs/MODEL.md). [The interactive page](explorer/index.html) shows the same numbers as a
small town with patients, workers and money moving through it.

## In short

- **It is price more than the amount of care.** The US spends $13,432 per person a year. Eleven
  similar countries average $7,393. The amount and mix of care explains about $120 of the $6,039
  difference. Prices and paperwork explain most of the rest. Between a fifth and a third stays
  unexplained, depending on how the gap is split.
- **Prices are highest where the buyer cannot walk away.** A private insurer has to reach a deal
  with the local hospitals. The price settles near what the insurer would lose without them, and
  that is about 2.2 times what Medicare pays. Making up for Medicare's low pay explains little of it.
- **What real hospitals are paid fits that story.** Insurance claims show it for 2,872 of them. The most
  expensive fifth gets 3.7 times the Medicare price, the cheapest fifth 1.6 times. The expensive ones
  spend about a tenth more on the same care and keep far more of what comes in. They do not treat more
  poor patients, and they are not rated better than hospitals in the middle.
- **Costs follow prices more than prices follow costs.** Hospitals were followed from 2016 to 2024. Where
  costs had grown more than at others, private prices did not rise more. Where Medicaid's pay for the same
  care suddenly went up or down, spending followed about half of the way within two years. The margins are
  wide, so this is not proof.
- **It is partly a market that fails, and mostly not a market.** Only about $12 of each $100 is spent where
  buyers can compare and go elsewhere. Repairing the market in every way at once would save about 4%, a tenth
  of the gap. Rules on prices would save more than twice as much. The government's own prices are high as well.
- **Private patients and insurers can seldom say no.** Something stands in the way for about $66 of each $100
  spent on them, most often that the patient has already paid the most the plan can ask. Where a buyer did get the
  power to walk away, mostly by law, prices were often a quarter to a half lower.
- **States keep new hospitals out, but that does not show in prices.** Where a new hospital needs a permit, a
  sixth as many open. Private plans pay about the same there, give or take a tenth.
- **When Medicaid suddenly pays a hospital more, most of the money is federal.** States decide on these raises. A tax
  on the hospitals often covers the state's part, and they generally get it back as higher pay. Medicare has one
  formula for the whole country, so its pay hardly ever jumps.
- **Everybody pays, and few people can see it.** Households carry nearly all of it in the end, but
  only 11% of that is paid at the counter.
- **It was cheaper in the 1990s mostly because each service was.** In today's dollars the country
  spent $8,342 per person in 1999 and $14,572 in 2023. An older population explains about a fifth of
  the increase.
- **The committee that advises on doctors' fees is a small part of it.** Replacing it would move about
  $33 billion a year between doctors and hardly change the total.
- **Cheaper simple care helps less than it seems.** A quick visit to a nurse practitioner has to cost about
  $50 on a full day and $90 on a half-empty one. But easy care brings more patients, so quick clinics alone
  probably save nothing. Paying all simple care what it has to cost would save about 4%.
- **No single change closes the gap.** The strongest package tried here cuts spending by about 11%.
  That is 25% of the gap with other countries.

## Why the price is what it is

American health care sets prices in two ways.

**Public programs post a price.** Medicare announces what it will pay. In 2023 that was less than
the average cost of the care, and hospitals lost about 13% on these patients
([MedPAC](https://www.medpac.gov/document/chapter-3-hospital-inpatient-and-outpatient-services-march-2025-report/)).
Most accept it anyway, because it still covers the extra cost of treating one more patient.

**Private insurers negotiate a price**, one hospital system at a time. A deal is worth a lot to both
sides, and the hospital has the stronger hand. Employers want a plan that includes the local
hospitals. Patients rarely see the price or pay it. An insurer without those hospitals loses
customers. So the price settles near what the insurer would lose without a deal, whatever the care
costs.

The best evidence for this comes from real life, not from the model. The same insurers negotiate
with the same hospitals for their Medicare Advantage members, and there they pay about what Medicare
pays: 5.6% less in 2009 and 2012
([Baker et al.](https://www.gsb.stanford.edu/faculty-research/publications/medicare-advantage-plans-pay-hospitals-less-traditional-medicare-pays))
and about the same in a 2026 study
([Brookings](https://www.brookings.edu/articles/do-medicare-advantage-plans-still-pay-hospitals-prices-close-to-traditional-medicares/)).
Two things are different there. By law, a hospital that turns down a Medicare Advantage contract can
collect no more than Medicare rates for those patients, so it has nothing better to hold out for. And
members can go back to traditional Medicare if their plan gets more expensive. Experts disagree about which of
the two matters more.

The simulator puts this next to the other usual explanations. Each row changes one feature of all
895 local markets.

| Situation                                                          | Private hospital price, times Medicare |
| ------------------------------------------------------------------ | -------------------------------------: |
| Today                                                              |                                   2.21 |
| Medicare pays all that its patients' care costs                    |                                   2.12 |
| Every market has at least five equal hospital systems              |                                   2.13 |
| Insurers spend employers' money as carefully as their own          |                                   2.10 |
| One insurer negotiates for 80% of private patients in every market |                                   1.53 |
| The law sets Medicare rates as the price when talks fail           |                                   1.12 |
| _Hospitals' average cost, for comparison_                          |                                 _1.13_ |

The size of each effect comes from published studies
([Frakt](https://pmc.ncbi.nlm.nih.gov/articles/PMC3160596), [Cooper et
al.](https://www.nber.org/papers/w21815), [Craig et al.](https://www.nber.org/papers/w25190) and the
Medicare Advantage evidence above) and from the prices of real hospitals [further
down](#what-real-hospitals-are-paid). The model did not discover them. What it adds is a common scale, and
on that scale the number of hospitals matters less than what happens when a buyer says no.

Real prices agree. In metro areas, hospitals whose owner has less than a tenth of the local stays still
get 2.4 times the Medicare price. Where the owner has more, it is about 2.6 times. Mergers do raise
prices, but most of the difference from Medicare is there without them.

### High prices become high costs

Hospitals that take in more per patient also spend more per patient, on staff, buildings and equipment. In
their reports for 2023, nonprofit hospitals that took in 10% more for the same care than others in their
state spent 6% to 7% more on it. Part of that is an illusion, because both figures rest on the same rough
count of care. Prices from insurance claims do not. Where higher private prices bring in 10% more,
nonprofit hospitals spend about 5% more (give or take 1.4) and for-profit hospitals about 2% more (give or
take 2.7). The model counts 60 cents of every extra dollar as cost at nonprofit hospitals and 20 cents at
for-profit ones.

It works in the other direction as well. When Medicare's pay grew slowly between 1996 and 2009, nonprofit
hospitals cut their spending by all they lost. For-profit hospitals took the loss out of their profit
([White and Wu](https://www.rand.org/pubs/external_publications/EP66107.html)).

So "prices only reflect costs" is partly circular. Today's costs are in part the result of
yesterday's prices. Lower prices bring costs down too, but slowly and not completely.

### What comes first, the price or the cost?

High prices and high costs go together, and one year cannot show which of them causes the other. So the
simulator follows hospitals from 2016 to 2024. Their yearly reports show what came in and what was spent.
RAND's three collections of claims show private prices in 2016 to 2018
([round 3](https://www.rand.org/pubs/research_reports/RR4394.html)), 2018 to 2020
([round 4](https://www.rand.org/pubs/research_reports/RRA1144-1.html)) and 2020 to 2022
([round 5](https://www.rand.org/pubs/research_reports/RRA1144-2-v2.html)). Each hospital is compared with
itself some years before, for the same amount of care, and with others in its state.

**Private prices do not follow a hospital's own costs.** This is the clearest result:

| Where this had happened                                  | Private price later | Give or take |
| -------------------------------------------------------- | ------------------: | -----------: |
| Spending on the same care had grown 10% more, up to 2019 |               −0.2% |         1.0% |
| The same, but in the years of the claims                 |                0.0% |         0.8% |
| The same care had cost 10% more to begin with            |               −0.6% |         0.3% |
| Temporary staff came to cost 1% of all spending more     |               +0.1% |         0.3% |

If prices followed costs even by half, one of the first two rows would read 1.2% or more. This was tried on
made-up hospitals, where the truth is known. Prices in dollars, for a stay or for an outpatient service, did
not follow either. The price seems to belong to the hospital: of the most expensive fifth in the claims of
2016 to 2018, 94% were still among the most expensive two fifths in those of 2020 to 2022.

**Costs follow money, in part and slowly.** The test is Medicaid, the insurance for people with low incomes.
What it pays a hospital for the same care sometimes rises by more than a third, or falls by more than a
quarter, from one year to the next, and stays there. Between 2018 and 2023 this happened 611 times: 447 raises
and 164 cuts. The middle raise was worth 4.6% of what the hospital spends. Spending had not moved before such a
jump. After it, spending followed. For a raise that brought in $100 more a year, hospitals spent $31 more in the
first year, $51 in the second and $61 in the third (give or take 16, 31 and 41). Cuts count in the same way,
the other way around. Other ways of asking give $46 to $54 for the first two years together. The strictest one,
which compares Medicaid's pay with that of the hospital's other payers, gives $25, give or take 29.

**Who decides on such a raise, and who pays for it?** Each state decides what Medicaid pays its hospitals, within
federal rules. It can change its price list, pay lump sums on top, or order Medicaid's private plans to pay more.
The federal government has to agree and carries most of the cost: in 2023 it paid 69% of all Medicaid spending.
The state's part often comes from a tax on the hospitals themselves, which they generally get back as higher pay
([HHS](https://aspe.hhs.gov/reports/financing-medicaid-through-provider-taxes-hospitals-spillover-effects-employment-based-coverage)).
[More on that below](#do-states-raise-prices-to-collect-more-tax). An official example shows how it works: the
hospitals pay $120 in tax, the federal government adds $120, the hospitals get $200 more, and the state keeps $40
([MACPAC](https://www.macpac.gov/wp-content/uploads/2020/01/Health-Care-Related-Taxes-in-Medicaid.pdf)).

Orders to private plans have grown the most, from $43 billion in 2021 to $144 billion in 2025
([HHS](https://aspe.hhs.gov/sites/default/files/documents/9c1230f7f2cac6000a60fd5ed8e8849c/State-Directed-Payments-Report.pdf)).
For 26 of the 29 largest, the state's part came from the providers that got the raise. And 11 of them lifted
pay to at least 90% of what private insurers pay
([MACPAC](https://macpac.gov/wp-content/uploads/2024/10/Directed-Payments-in-Medicaid-Managed-Care.pdf)). So a
government price was copied from the private one. A law of 2025 changes that. New orders may not go above
Medicare's price, or 110% of it in states that did not expand Medicaid. Older ones shrink step by step from 2028
([MACPAC](https://www.macpac.gov/wp-content/uploads/2026/09/02_September-Slides-State-Directed-Payments-and-Health-Care-Related-Taxes.pdf)).

Some of the extra pay only replaced other money or was booked under another name, so the test counts only what
raised the hospital's income as a whole. Where the raises came from is [shown below](#why-medicaids-pay-jumped).

**Extra costs bring in little.** In 2021 and 2022 nurses were scarce. The bill for temporary staff rose from
$13 billion in 2019 to $40 billion in 2022. Hospitals that needed more of them than their neighbors got back
$24 of each extra $100, give or take 28. Two years later it was $16, and nothing by the strictest count.

**One test does not fit so well.** If money came first, growth in income should come before growth in
spending, and not the other way around. In fact each is followed by a little growth in the other. Where
income for the same care had grown 10% more over two years, spending grew 0.6% more in the next two. Where
spending had grown 10% more, income grew 1.2% more. Hospitals that simply keep growing would show the same
without any cause, so this settles nothing. But it does not help the case either. As prices in claims do not
rise, these hospitals probably do and bill for more.

So high prices explain high costs better than the other way around. But this is not proof:

- **The margins are wide,** most of all for the money and by kind of owner. Too few for-profit hospitals had
  a jump to say anything about them.
- **The method reads a little too high.** On made-up hospitals it finds about $10 too much for money and up to
  $20 too much for costs. The real answers are probably lower by about that much. A first version was further
  off, because hospitals that take on harder cases earn more and spend more. It was dropped.
- **Part of the extra spending may be tax.** Many of Medicaid's raises are paid for by a state tax on hospitals,
  and that counts as spending. The tax must apply equally to all hospitals and is 6% of what they take in at
  most ([KFF](https://www.kff.org/medicaid/5-questions-and-answers-about-medicaid-and-provider-taxes/)), so little
  of it should remain when hospitals of one state are compared. But there are exceptions, and pay for staff rose
  less clearly than spending as a whole.
- **Contracts run for several years.** A price that takes more than about three years to follow the costs would
  be missed.
- **It only compares neighbors.** Costs that rise at every hospital at once may well raise prices everywhere.
  When 20 states began to tax their hospitals and paid the money back through Medicaid, employer premiums
  rose by 1.5% to 1.7% more than elsewhere
  ([HHS](https://aspe.hhs.gov/reports/financing-medicaid-through-provider-taxes-hospitals-spillover-effects-employment-based-coverage),
  in a report that argues for limits on such taxes).
- **Not all hospitals are alike.** After the stock market losses of 2008 the average hospital did not raise
  its prices, but those with market power did
  ([Dranove and others](https://www.nber.org/papers/w18853)).

### Why Medicaid's pay jumped

**The jumps are Medicaid's, not Medicare's.** Medicare has one formula for the whole country, which moves a little
every year. Each state decides what Medicaid pays, and it can change that from one year to the next. By the same
rule, with pay for the same care up by over a third or down by over a quarter:

| 2018 to 2023                       | Hospital-years that could be judged | Raises | Cuts | One raise in |
| ---------------------------------- | ----------------------------------: | -----: | ---: | -----------: |
| Medicaid                           |                               6,040 |    447 |  164 |           14 |
| Medicare, its basic price per stay |                              11,703 |     65 |   54 |          180 |

The middle raise was 72% more for the same care. It took Medicaid's pay from 48% to 74% of what others pay. At
hospitals where nothing jumped it stayed a little over half. So raises tended to go to hospitals that Medicaid had
paid less than usual, and lifted them above the rest. All together they were worth $8.5 billion a year, almost half
of it in the thirty largest.

**What was behind them?** The hospitals' reports do not say. But in six states public records show a new or larger
program of extra pay. Of the 447 raises, 125 came there in the same years, with a third of the money:

| State and years         | Raises | $ millions a year | What changed                                                                                                                                                                                                                                                  | Who pays the state's part                                                                                                                                                                            |
| ----------------------- | -----: | ----------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Texas, 2018 to 2023     |     69 |             1,006 | Raises by kind of hospital and area, set anew each year ([Texas](https://pfd.hhs.texas.gov/node/5531)). In 2021 they ran from 0% to 172% ([list](https://pfd.hhs.texas.gov/sites/default/files/documents/hospital-svcs/2021/2021-01-uhrip-rate-increase.pdf)) | Local governments. The state itself adds nothing ([rule](https://www.law.cornell.edu/regulations/texas/1-Tex-Admin-Code-SS-353-1306))                                                                |
| North Carolina, 2021    |     31 |               633 | Yearly lump sums became part of the regular price before private plans took over Medicaid ([approval](https://www.medicaid.gov/medicaid/spa/downloads/NC-21-0004.pdf))                                                                                        | Mostly the hospitals, through a tax and transfers from public ones ([state paper](https://medicaid.ncdhhs.gov/addressing-hospital-supplemental-payments-transition-managed-care/download))           |
| Kentucky, 2021 and 2022 |      6 |               457 | Extra pay for every stay                                                                                                                                                                                                                                      | The hospitals, through a charge for each stay ([law](https://apps.legislature.ky.gov/law/acts/21RS/documents/0060.pdf))                                                                              |
| Illinois, 2018 and 2019 |     14 |               302 | New rates from July 2018                                                                                                                                                                                                                                      | In part a new tax on hospital services ([approval](https://www.medicaid.gov/State-resource-center/Medicaid-State-Plan-Amendments/Downloads/IL/IL-18-0005.pdf))                                       |
| Louisiana, 2023         |      3 |               242 | Medicaid's private plans had to pay hospitals more from July 2022 on                                                                                                                                                                                          | A larger tax on hospitals ([state analysis](https://jlcb.legis.la.gov/Docs/2021/aug/August%202021%20RTC%20SCR%2027%20LA%20Directed%20Paymnet%20Analysis.pdf))                                        |
| Florida, 2022           |      2 |               219 | The same, from 2021 to 2022 on                                                                                                                                                                                                                                | A local tax on hospitals ([Florida TaxWatch](https://floridataxwatch.org/Research/Full-Library/ArtMID/39591/ArticleID/19046/Addressing-the-Medicaid-Funding-Gap-Through-a-Directed-Payment-Program)) |

- **In North Carolina it was mostly not a raise at all.** The pay jumped at 31 of the 32 hospitals that could be
  judged, but it was mostly the same money in another form. Medicaid's part of the hospitals' income went from 7%
  in 2020 to 11% in 2022, while all their income grew no faster than in other states. The state expected no change
  in its budget
  ([notice](https://medicaid.ncdhhs.gov/documents/files/spa-21-0004-public-notice-inpatient-3-9-2021/open)).
- **In Kentucky it was new money.** Medicaid's part went from 17% in 2020 to 21% in 2023, and all income grew 6%
  more than elsewhere.
- **Not every jump is money.** In 58 of the 447, Medicaid paid about as much as before for far fewer patients.
- **For most raises no reason was found.** That goes for the largest group as well, nine raises in California in 2021
  with $674 million. States with many raises were searched first, and not all states were searched. And a program in
  the same year is a likely reason, not proof for any one hospital.

### Do states raise prices to collect more tax?

In a way, yes. But the price they raise is Medicaid's, and the prize is federal money. The tax is the tool.

- **How it works.** The state taxes its hospitals and gives the money back as higher Medicaid pay. The federal
  government then adds its part to every dollar. Louisiana planned a raise of about $900 million a year in 2021. The
  hospitals were to pay $126 million of it through a larger tax, and nothing more was to come from the state's
  budget. So of each $100 the federal government would pay $86, the hospitals $14 and the state $0
  ([state analysis](https://jlcb.legis.la.gov/Docs/2021/aug/August%202021%20RTC%20SCR%2027%20LA%20Directed%20Paymnet%20Analysis.pdf),
  a plan; the final amounts may differ).
- **Nearly every state does it.** In 2009, 23 states taxed their hospitals
  ([HHS](https://aspe.hhs.gov/reports/financing-medicaid-through-provider-taxes-hospitals-spillover-effects-employment-based-coverage)).
  Now 47 do, and the taxes bring in about $62 billion a year
  ([KFF](https://www.kff.org/medicaid/5-questions-and-answers-about-medicaid-and-provider-taxes/)).
- **The hospitals get most of it.** Hospitals, other providers and local governments put up $63 billion of the
  states' part in 2018. About $47 billion of that went into payments to the same ones. Officials in three of eleven states
  said they had brought in such taxes to keep or raise pay when budgets were tight
  ([GAO](https://www.gao.gov/products/gao-21-98)).
- **Some states keep a part.** North Carolina took $110 million in the first year for its own Medicaid budget, and more
  since ([law](https://ncleg.gov/EnactedLegislation/Statutes/HTML/ByArticle/Chapter_108A/Article_7B.html)). Kentucky's
  law only lets the state cover the cost of running the program.
- **Private plans may pay for part of it.** Where 20 states began to tax their hospitals, employer premiums rose by
  1.5% to 1.7% more than elsewhere (HHS, same report). There is also a new link. Many states now set Medicaid's pay as
  a share of what private plans pay, so the higher private prices are, the more federal money a state can draw. Some
  authors argue that this gives states a reason to accept high private prices. The numbers here cannot show whether
  it does.
- **A law of 2025 limits it.** It bans new and higher taxes of this kind. In states that opened Medicaid to
  more adults, the highest rate falls from 6% to 3.5% of hospitals' income by 2032 (KFF, same page).

### Is it to make up for Medicare?

It looks that way. Medicare pays hospitals less than the care of its patients costs, and private money
fills the hole. This is where the money of private plans goes, in the model:

| Use                                                    | Cents of each dollar | $ billions |
| ------------------------------------------------------ | -------------------: | ---------: |
| Care of the private plans' own patients                |                   55 |        304 |
| Cost of Medicare patients that Medicare does not cover |                   21 |        117 |
| Cost of Medicaid patients that Medicaid does not cover |                    9 |         48 |
| Cost of uninsured patients that nobody covers          |                    3 |         19 |
| Left over                                              |                   12 |         70 |

This is a generous count of the hole, because it shares out everything hospitals spend. It comes to $165
billion for Medicare and Medicaid together. The hospital association says $130 billion
([AHA](https://www.aha.org/press-releases/2025-04-30-new-aha-report-hospitals-and-health-systems-squeezed-persistent-economic-challenges)).

But the table shows where the money goes, not why the price is what it is. If hospitals raised private
prices to make up for Medicare, three things should follow. The evidence is against all three.

- **Hospitals with more Medicare and Medicaid patients should charge private plans far more.** To take in
  as much per patient they would need private prices about 2.5% higher for each extra percentage point of
  such patients. In insurance claims for about 2,500 hospitals the difference is between nothing and 0.4%,
  depending on how they are compared. CBO found 0.1% with older claims
  ([CBO](https://www.cbo.gov/publication/57422), with nothing else held constant). Medicaid and uninsured
  patients leave the largest hole, and hospitals that treat many of them are not paid more at all.
- **Private prices should rise when Medicare pays less.** Where Medicare's pay grew slowly between 1995
  and 2009, private prices grew slowly as well, and hospitals cut their costs
  ([Baker](https://www.chcf.org/resource/does-shift-happen-key-concepts-and-evidence-in-the-hospital-cost-shifting-debate/),
  a review of the studies). Medicaid shows the same from the other side. Where it came to pay a hospital more
  between 2019 and 2022, private prices hardly fell: by 0.1%, give or take 0.2, for extra money worth 1% of
  what the hospital spends.
- **Private Medicare plans should pay more than Medicare too.** The hole is just as deep there, and the
  insurers and hospitals are the same. Yet they pay about Medicare's price, as described above.

CBO and the review both conclude that hospitals mostly do not shift costs this way. An older review
expects some of it, about 20 cents for every dollar that Medicare cuts
([Frakt](https://pmc.ncbi.nlm.nih.gov/articles/PMC3160596)). At that rate, if Medicare paid the missing
$117 billion, private plans would save $23 billion and pay 2.12 instead of 2.21 times the Medicare price.

Mostly it works the other way around. Hospitals charge what they can get and spend much of it. Next to
those costs, Medicare's price looks too low. Hospitals that MedPAC counts as relatively efficient lost
only about 2% on Medicare patients in 2023
([MedPAC](https://www.medpac.gov/document/chapter-3-hospital-inpatient-and-outpatient-services-march-2025-report/)).
And when the simulator caps private prices at 1.5 times Medicare's, hospitals spend 7% less per patient.
That alone cuts the loss on Medicare patients from 13% to about 5%.

The hole is still real for a hospital with few private patients, or for one that would lose its private
prices overnight. Costs do not come down all the way: under the same cap, hospitals as a group would lose
1% of what they take in.

### What real hospitals are paid

Every hospital that treats Medicare patients sends in a yearly report with its size, patients, income and
spending ([CMS](https://data.cms.gov/provider-compliance/cost-report/hospital-provider-cost-report)). The
simulator uses the 4,516 general hospitals of 2023 as they describe themselves.
[The page](explorer/index.html) lets readers look up their own.

The reports do not say what private plans pay. Insurance claims do. RAND collected them for 2020 to 2022,
mostly from employers that pay for their workers' care themselves
([RAND](https://www.rand.org/pubs/research_reports/RRA1144-2-v2.html)). They cover about 6% of what
private plans pay hospitals and show a price for 2,872 of these hospitals, which have 87% of all beds.
Leaving out small rural hospitals and children's hospitals, here they are in five groups of equal size:

| Hospitals by private price                | Lowest fifth | Second | Middle | Fourth | Highest fifth |
| ----------------------------------------- | -----------: | -----: | -----: | -----: | ------------: |
| Private price, times Medicare             |         1.62 |   2.11 |   2.52 |   2.92 |          3.70 |
| The same, worked out from their own books |         1.45 |   1.98 |   2.10 |   2.43 |          2.79 |
| Kept of every $100 that comes in          |       −$1.40 |  $2.40 |  $5.80 |  $8.20 |         $8.60 |
| Hospitals that lose money                 |          58% |    45% |    33% |    27% |           24% |
| Spending on the same care, average is 100 |           94 |    100 |     99 |    101 |           104 |
| Care for Medicare patients                |          38% |    43% |    44% |    46% |           49% |
| Care for Medicaid patients                |          22% |    17% |    16% |    16% |           18% |
| Rated four or five stars by Medicare      |          24% |    38% |    47% |    47% |           46% |

- **High prices go with high surpluses and somewhat higher costs.** The most expensive fifth is paid 2.3
  times as much as the cheapest for the same care. It spends 11% more on that care and still keeps $8.60
  of every $100. The cheapest fifth loses $1.40.
- **They do not make up for poor patients.** The cheapest fifth treats the most Medicaid patients, and
  more than half of its hospitals lose money. The expensive ones do treat more Medicare patients. But
  making up for all of them would take prices about a quarter higher, not more than twice as high.
- **They are not a sign of better care.** Medicare rates the most expensive fifth about like the middle
  one. The cheapest fifth is rated worse.
- **Who owns the hospital tells the most.** One company's hospitals in the same area get similar prices:
  company and area together explain 73% of the differences. The state explains 28%, and everything in a
  hospital's own report together 15%. Even within one area prices differ. Where claims show three owners
  or more, the most expensive one typically gets 44% more than the cheapest. What makes one company
  stronger than another, such as its name, its contracts or how hard it bargains, cannot be seen in these
  numbers.
- **Being big in one place helps a little.** Where an owner has 10 points more of the local stays, its
  prices are about 2% higher. By their own reports, hospitals with about half of the beds in their metro
  area keep $6.70 of every $100. Those with 1% of the beds keep $1.90.
- **Medicaid is a burden.** Among all hospitals, the fifth with the most Medicaid patients keeps $1.00 of
  every $100, and 54% of them lose money. The fifth with the fewest keeps $7.50.
- **For-profit hospitals keep the most:** $15.00 of every $100, against $4.30 at nonprofits. They also spend
  16% less on the same care. Part of this may be their choice of places and patients.

None of this proves a cause. Following hospitals over the years says a little more, as
[shown above](#what-comes-first-the-price-or-the-cost).

**Is the average 1.7 or 2.5 times Medicare?** The sources disagree. RAND's claims say 2.4 to 2.5, CBO's
say 2.2 ([CBO](https://www.cbo.gov/publication/57422)), and the hospital association's survey implies
about 1.7. The model uses 2.2. The hospitals' own reports do not settle it. Take away what Medicare and
Medicaid paid, and everyone else with insurance paid about 2.1 times Medicare's price. But the reports
leave open how large the stays of other patients are, how much outpatient care counts, and how much of the
income belongs to doctors on staff. Depending on that, the answer is anywhere from 1.8 to 2.6.

What the reports do confirm is the difference between hospitals. Where claims put the most expensive fifth
at 2.3 times the price of the cheapest, the hospitals' own books say 1.9 times.

### Many buyers, each with its own rules

The lack of one strong buyer shows up in two other places.

- **Brand-name drugs.** After rebates, similar countries pay about a third of the US price
  ([RAND](https://www.rand.org/pubs/research_reports/RRA788-3.html)).
- **Paperwork.** Running insurers and programs costs $1,062 per person in the US and about $278 in
  similar countries. Hospitals and practices then need their own staff to deal with every insurer's
  rules.

### The committee that values doctors' work

Medicare pays doctors from one list with more than 7,000 services. A committee of the American Medical
Association, the RUC, advises how much each service is worth compared with the others. Does it keep
competition from lowering prices? Partly, but the effect on the total is small.

**What it does.** Doctors advise on what doctors are paid, and Medicare accepted 87% of the advice
between 1994 and 2010 ([Laugesen et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC5590651)). Private
insurers often copy the list: at one large insurer, three quarters of the services follow it
([Clemens et al.](https://www.nber.org/papers/w21642)). Values also come down slowly when a service
gets quicker. For 607 services that were checked again, the time counted fell 18% and the value of the
work only 9%
([MedPAC](https://www.medpac.gov/wp-content/uploads/import_data/scrape_files/docs/default-source/reports/jun18_ch3_medpacreport_sec.pdf)).

**What it does not do.** It does not set the total, because by law a raise for one service is paid for
by all the others. It has no say over what private insurers pay on top, or over hospital and drug
prices. What Medicare pays for one unit of doctors' work has even fallen by almost half since 1999,
after inflation ([AMA](https://www.ama-assn.org/system/files/2021-01/cf-history.pdf)). Some services,
visits among them, now count for more units than they did.

How wrong the values are is disputed. In three health systems the list counted 35% more hours than the
typical doctor worked, and about twice the hours in heart care and radiology (MedPAC, same report). A
study of 293 operations found large errors in both directions, but no general exaggeration
([Chan et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC6543528)).

| Without the committee                                                                   | $ billions a year | Likely range |
| --------------------------------------------------------------------------------------- | ----------------: | -----------: |
| Measure the work. Visits gain 10% and everything else on the list pays for it           |                +3 |     0 to +18 |
| Pay 10% less for procedures, scans and tests, and keep the savings                      |               −27 |   −68 to −14 |
| No official list. Medicare pays what private insurers agree to                          |               +81 |  +43 to +150 |
| _For comparison: patients shop for scans, lab tests and planned procedures_             |               −76 |  −128 to −25 |
| _For comparison: no private insurer pays a hospital more than twice the Medicare price_ |              −109 |  −156 to −37 |

- **Measuring the work changes who is paid, not how much is paid.** About $33 billion moves from
  procedures, scans, tests and therapy to visits. Better-paid visits could draw more doctors into
  primary care. The model does not follow that.
- **Bargaining would not correct the list.** Private insurers are free to pay something else, and they
  pay more: about $122 for a primary-care visit that Medicare values at $100, and $160 for a procedure
  at the same value. These ratios are inputs from published claims, not results.
- **The 10% is an example.** MedPAC uses it for its own calculation. Nobody has measured the whole
  list.
- **The amount of care stays the same here,** because the evidence points both ways. Medicare's
  actuaries expect doctors to make up part of a cut by doing more. A study of past fee changes found
  that they do more where fees are higher
  ([Clemens and Gottlieb](https://ideas.repec.org/a/aea/aecrev/v104y2014i4p1320-49.html)). This is the
  main reason the ranges are wide.

**Competition does lower prices where it can work:** the product is the same everywhere, several sellers
want the business, and the buyer can say no. Medicare's prices for medical equipment fell 45% when
suppliers had to bid
([CMS](https://www.cms.gov/newsroom/fact-sheets/expansion-competitive-bidding-program-will-increase-competition-maintain-quality-and-save-medicare)).
At an employer whose staff paid the difference for a more expensive lab, the price per lab test fell 32%
([Robinson et al.](https://ajmc.com/view/patient-access-to-reference-pricing-prompts-choice-of-lower-cost-testing-laboratories-cost-savings)).
Little of health care is bought that way. An emergency patient cannot shop, and an insurer cannot leave
out the only hospital in town.

The profession has also spoken on how many doctors there should be. In 1999 the AMA's policy was that
medical schools should graduate no more doctors than in 1997
([AMA policy](https://fbaum.unc.edu/lobby/011_Grad_Med/Organizational_Statements/American_Medical_Association/AMA_H.305.935_Policy_Options_for_Support_of_GME.htm)).
In the model 10% more clinicians save $29 billion a year, but that effect is a guess.

## Where the gap comes from

The same $6,039 per person can be described in two ways. Never add the two tables together.

The comparison comes from
[Peterson-KFF](https://www.healthsystemtracker.org/chart-collection/how-do-healthcare-prices-and-use-in-the-u-s-compare-to-other-countries/).
It leaves out research and construction and rests on older data, so its $13,432 is lower than the
$14,572 per person behind the $4,925 billion total. Their
[newer edition](https://www.healthsystemtracker.org/chart-collection/health-spending-u-s-compare-countries/)
puts 2024 at $14,775 against $7,860.

**By price: who sets it**

| Reason                                                             | Per person |     Likely range |
| ------------------------------------------------------------------ | ---------: | ---------------: |
| Medicare's own rates are above public prices abroad                |     $2,328 | $1,853 to $2,670 |
| Brand-name drugs cost more                                         |     $1,020 |   $894 to $1,132 |
| Private insurers pay hospitals and doctors more than Medicare does |       $946 |   $814 to $1,022 |
| Insurance administration costs more                                |       $784 |     $703 to $842 |
| Different amounts and kinds of care                                |       $122 |    −$314 to $540 |
| Long-term care and other services                                  |      −$467 |   −$786 to −$206 |
| Not explained                                                      |     $1,306 |   $869 to $1,975 |

**By income: who receives it**

| Reason                                                  | Per person |     Likely range |
| ------------------------------------------------------- | ---------: | ---------------: |
| Everyone earns more in America, health workers included |     $1,097 |   $885 to $1,343 |
| Brand-name drugs cost more                              |       $941 |   $822 to $1,047 |
| Insurance administration costs more                     |       $784 |     $703 to $842 |
| Paperwork inside hospitals and practices                |       $670 |     $516 to $761 |
| Doctors' pay beyond the general difference              |       $446 |     $256 to $583 |
| Devices, supplies, buildings and equipment cost more    |       $349 |     $121 to $478 |
| Surplus and profit of hospitals and practices           |       $232 |     $143 to $297 |
| Different amounts and kinds of care                     |        $71 |    −$409 to $504 |
| Long-term care and other services                       |      −$467 |   −$786 to −$206 |
| Not explained                                           |     $1,916 | $1,443 to $2,536 |

Three things to take from this:

- **The largest piece is the least certain.** Even if private insurers paid Medicare rates, American
  hospital and doctor care would still cost far more than abroad. How much more rests on price
  comparisons for a handful of procedures and on doctors' incomes.
- **Part of the gap is not a failure.** Rich countries spend more on health, and American staff could
  earn more in other jobs too. A country with US income would be expected to spend about $9,201 per
  person ($8,502 to $13,397, depending on how income is measured).
- **Private prices are a smaller part of the gap than the headlines suggest,** because private
  insurance pays for only about a third of hospital care. They matter most to the people who carry
  them: workers and their families.

### What is not a main cause

- **Using too much care.** Americans see doctors and stay in hospital less often than people in
  similar countries, and get more scans, procedures and newer drugs. It roughly cancels out.
- **Insurer profit.** About $38 billion, 0.8% of spending. Regulators counted how much of what insurers
  keep was profit in 2023, before tax and investment income: 13% at private plans, 8% at Medicare plans
  and 18% at Medicaid plans
  ([NAIC](https://content.naic.org/sites/default/files/topics-industry-snapshot-analysis-reports-2023-annual-report-health.pdf)).
  Plans that employers fund themselves are not counted there, so the same share is assumed for them. At
  the shares of 2020, the best of the ten years in the report, profit would be $70 billion or 1.4%. The
  insurers that report made nearly $25 billion after tax and with investment income. Running insurers and
  programs costs almost nine times as much as their profit.
- **Lawsuits.** With the extra care they cause, they cost about 2.4% of spending in 2008
  ([Mello et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC3048809/)). The reform tried here saves only
  part of that, about $18 billion or 0.4%. Its effect size is from memory of a CBO analysis.
- **Secret prices.** Publishing every price saves about $3 billion, using CBO's effect size. Seeing a
  price does not help a buyer who cannot refuse it.
- **Unpaid bills of the uninsured.** By published counts $22 to $35 billion a year, well under 1% of
  spending.
- **Long-term care.** The US spends less on it than similar countries.

## Who pays in the end

Employers, insurers and governments pass money on. In the model people pay all of it except gifts,
investment income and other business, which cover 7%. Of what households pay, 54% is taxes, 34% is
premiums and 11% is paid at the counter. More than half of the premiums are raises people never got,
because the employer bought insurance with that money.

| Main coverage                     | People (millions) | Pays per person a year | Own care costs |
| --------------------------------- | ----------------: | ---------------------: | -------------: |
| Job insurance                     |             157.5 |                $20,700 |         $8,400 |
| Own plan                          |              17.5 |                $12,700 |        $11,400 |
| Medicare, including private plans |              65.2 |                $13,100 |        $20,800 |
| Medicaid                          |              61.0 |                 $1,300 |        $11,600 |
| No insurance                      |              24.9 |                 $4,700 |         $1,700 |

A person with job insurance pays about $11,500 of that $20,700 as taxes, $5,700 as raises they never
got, $1,900 as premiums taken from pay and $1,600 at the counter. Only the last two are easy to
notice. Uninsured people put in about $3,100 a year each through taxes, more than the $1,700 that is
paid for their care.

Read this table as one year, not a lifetime: today's workers are tomorrow's Medicare members. It also
rests on two assumptions. Economists broadly agree that premiums come out of wages in the long run,
and the tax rates by income were entered from memory (see [the limits](docs/MODEL.md#limits)).

### One patient, three prices

A simulated 51-year-old man with job insurance, diabetes and asthma has one costly hospital stay, one
emergency visit, regular checks and 61 prescriptions. His year costs $78,608 and he pays $4,887 of it. The
hospital and doctor care in that year costs $70,352 with his plan. The same care would cost $39,211 if
traditional Medicare paid and $40,574 if Medicaid paid.

## Why it cost less in the 1990s

The simulator also runs 1999, with the ages, insurance, prices and amounts of care recorded around that
year. Amounts are in 2023 dollars.

![The town of 1999, with smaller buildings inside the pale outlines of today's](docs/town-1999.png)

_The same town of 1,000 people in 1999. Pale outlines show the size of today's buildings. On
[the page](explorer/index.html), the 1999 button switches between the two._

| Per person a year                |   1999 |    2023 | Change |
| -------------------------------- | -----: | ------: | -----: |
| Hospitals                        | $2,580 |  $4,441 |   +72% |
| Doctors and clinics              | $1,764 |  $3,038 |   +72% |
| Nursing, home and community care | $1,129 |  $1,930 |   +71% |
| Dentists, therapists, equipment  |   $906 |  $1,626 |   +79% |
| Prescription drugs               |   $690 |  $1,281 |   +86% |
| Running the insurance            |   $452 |  $1,098 |  +143% |
| Research and buildings           |   $553 |    $691 |   +25% |
| Public health                    |   $267 |    $467 |   +75% |
| **Total**                        | $8,342 | $14,572 |   +75% |

What changed:

- **Each service costs more.** There were 95 hospital stays per 1,000 people in 1999 and 71 in 2023, but
  job insurance now pays about $38,300 for one instead of $17,600. An average brand-name prescription
  went from $95 to $453.
- **Private prices left Medicare's behind.** Averaged over all bills, private plans paid hospitals 1.19
  times the Medicare price in 1999 and 2.27 times in 2023. Both buy the same care, so this part is
  price alone. It explains 37% of the growth in hospital spending. For doctors the ratio only went from
  1.24 to 1.37.
- **That start is well supported, today's end is not.** A federal survey found that private insurers paid
  about 10% more than Medicare for a hospital stay in 1996 to 2001 and 75% more in 2012
  ([Selden et al.](https://www.rand.org/pubs/external_publications/EP50983.html)). The hospital association's
  survey says 15% more in 1999 and 67% more in 2016
  ([AHA](https://www.aha.org/system/files/2018-05/2018-chartbook-table-4-4.pdf)). The 2.27 rests on
  insurance claims. If the survey is right, this explains 24% of the growth instead of 37%.
- **Running the insurance costs more than twice as much.**
- **People are older.** With the ages of 1999, spending would be 8% lower today. That is about a fifth
  of the increase.

Private prices were probably lower then because insurers could say no. Nine in ten workers were in
managed plans that steered them to chosen doctors and hospitals
([KFF](https://www.kff.org/wp-content/uploads/2013/04/the-1999-employer-health-benefits-annual-survey.pdf)).
One study found that HMOs spent 30% to 40% less on heart patients, nearly all of it through lower prices
([Cutler et al.](https://hcp.hms.harvard.edu/publication/how-does-managed-care-do-it)). Patients and
doctors pushed back, states limited these plans, and spending rose
([Pinkovskiy](https://www.newyorkfed.org/medialibrary/media/research/economists/pinkovskiy/Impact_of_Political_Backlash_on_Health_Care_Costs.pdf)).

It also felt more affordable. A family plan through a job cost about 11 weeks of a
[typical worker's pay](https://fred.stlouisfed.org/data/AHETPI.txt) in 1999 and 21 weeks in 2023,
counting the employer's part. The average deductible in a job plan was $195 a person and is $1,759 now.

It was not better for everyone. Of 1,000 people, 145 had no insurance, against 74 now. Medicare did not
cover prescriptions yet. People paid 16% of their health costs at the counter, against 11% now.

Two cautions:

- **A price here is what one stay or one visit costs,** so more treatment per stay looks like a higher
  price. The [official price index](https://fred.stlouisfed.org/data/DHLCRG3A086NBEA.txt) tries to leave
  that out, and by that measure health care prices rose no faster than others. Only the gap between
  private and Medicare prices is free of this problem.
- **The simulated 1999 borrows from today.** Hospitals, insurers, families and most illness rates are those
  of 2023, because comparable records were not at hand. More than half of the inputs
  that are its own are estimates.

## Why technology has not made simple care cheap

A sore throat, a blood test or a mole removal needs little time and little equipment. So what does such
care have to cost, why does the price not follow, and what would it save to move it to small shops with
less-trained staff?

![The town with a small quick clinic, marked by a green cross, between the doctors and the
pharmacy](docs/town-clinics.png)

_The town after every drugstore gets a quick clinic. It is the small building with the green cross. On
[the page](explorer/index.html) readers can run such a clinic themselves._

### What it has to cost

Take a small room in a drugstore with a nurse practitioner, a medical assistant and time for 32 quick
visits a day. Pay, rent and equipment come to about $1,380 a day, whether or not anybody comes in. So the
cost of a visit depends mostly on how full the clinic is.

| From a nurse practitioner, paid in cash            | Full day | Half full |
| -------------------------------------------------- | -------: | --------: |
| Sore throat, rash or bladder infection, 15 minutes |      $48 |       $91 |
| Check-up with two blood tests, 30 minutes          |     $109 |      $196 |
| Stitches, or a mole removed, 30 minutes            |     $121 |      $208 |

- **Billing an insurer adds about $20** a visit
  ([Tseng et al.](https://jamanetwork.com/journals/jama/article-abstract/2673148)).
- **Cheaper staff help less than a full day does.** With a doctor the quick visit costs $63 on a full day.
  With an assistant guided by software it would cost $28, but the law does not allow that today.
- **Two real prices are close to this.** A visit to a family doctor in France costs €30
  ([French government](https://www.service-public.gouv.fr/particuliers/actualites/A17435?lang=en)).
  Walmart charged $40 in 2019
  ([price list](https://corporate.walmart.com/content/dam/corporate/documents/press-center/in-dallas-georgia-walmart-unveils-enhanced-store-experience-and-first-ever-walmart-health-center/summarized-pricing-list-for-dallas-as-of-9-11-191.pdf))
  and has since closed all its health centers.
- **Real clinics cost more.** Three university clinics measured $149 to $184 for a follow-up
  visit to a doctor, with no-shows, phone calls and records
  ([University of Virginia and Harvard Business School](https://hit.healthsystem.virginia.edu/sites/hit/assets/File/Departments/PMO/OSE/STFM%202017%20Draft.pdf)).
- **Check-ups are not where the money is.** They are 0.5% of what employer plans spend
  ([HCCI](https://healthcostinstitute.org/all-hcci-reports/spending-on-preventive-services-represents-a-small-fraction-of-total-health-care-spending-but-costs-to-individuals-could-be-high-without-aca-protection/)).

Pay comes from the federal wage survey, and the blood tests cost what independent labs charge. The minutes
and the $80,000 a year for rent, equipment and management are assumptions. At $50,000 or $150,000 the quick
visit costs $44 or $57 on a full day.

### Why the price does not follow

- **Few pick the cheaper place.** On the way to an MRI of the leg, people pass six cheaper places. Their
  doctor names the place, and insurance pays most of the bill
  ([Chernew et al.](https://tobin.yale.edu/sites/default/files/2023-02/Physician%20agency%2C%20consumerism%2C%20and%20the%20consumption%20of%20lower-limb%20MRI%20scans.pdf)). A common blood test costs private plans $8 at an
  independent lab and $51 at a hospital
  ([HCCI](https://healthcostinstitute.org/images/pdfs/HCCI%20Lab%20Brief_103124.pdf)).
- **The cheap way earns less.** At one Midwestern hospital group, freeing a pinched nerve in the wrist cost
  $2,196 in an operating room and $549 in a small procedure room. After costs the group kept $1,011 or $86
  ([Hurley et al.](https://pubmed.ncbi.nlm.nih.gov/41873342/)).
- **Easy care brings more patients.** At one insurer 58% of visits to quick clinics were extra, and spending
  rose by $14 per person a year ([Ashwood et al.](https://www.rand.org/news/press/2016/03/07.html)). For
  visits by phone or video it was 88% ([Ashwood et al.](https://pubmed.ncbi.nlm.nih.gov/28264950/)).
  Urgent-care centers see 37 patients for each emergency visit they prevent
  ([Wang et al.](https://pubmed.ncbi.nlm.nih.gov/33819095/)).
- **Empty chairs cost money.** A quick clinic needs about two patients an hour. In 2010 the typical one had
  1.1 ([American Medical News](https://amednews.com/article/20100301/business/303019953/4/)). Of 1,750
  clinics in 2023, 1,166 are left ([JUCM](https://www.jucm.com/retail-clinics-shrink-by-33/)). Walmart
  closed its 51 health centers because of what insurers paid and what the centers cost to run
  ([CNBC](https://www.cnbc.com/2024/04/30/walmart-to-shutter-health-centers-virtual-care-service.html)).
- **Rules keep cheaper staff out.** Nurse practitioners may work without a doctor in 27 states
  ([AANP](https://storage.aanp.org/www/documents/research/TIP_snapshot.pdf)). Where the rules are stricter,
  a child's check-up costs 3% to 16% more ([Kleiner et al.](https://www.nber.org/papers/w19906)).
- **Fee lists catch up slowly.** When a service gets quicker, its price follows late and only in part. See
  [the committee](#the-committee-that-values-doctors-work).
- **New tools are used to do more.** At one health plan, keyhole surgery made each gallbladder operation 25%
  cheaper. So many more people had one that the plan spent 11% more
  ([Legorreta et al.](https://pubmed.ncbi.nlm.nih.gov/?term=Increased+cholecystectomy+rate+after+the+introduction+of+laparoscopic+cholecystectomy)).
  At one hospital group, doctors whose notes were written by AI billed 5.8% more
  ([Healthcare Dive](https://www.healthcaredive.com/news/Study-AI-scribes-boost-physician-productivity-increase-revenue/879731/)).

**Where sellers do compete, prices fall.** From 2012 to 2022 a blood count became 18% cheaper at independent
labs and 13% more expensive at hospitals (HCCI, same brief). Laser eye surgery, which patients pay for themselves,
costs about 45% less than in 1998 after inflation
(from prices collected by [HumanProgress](https://humanprogress.org/vision-abundance-doubles/)).

### What it could save

| Change                                                                      | $ billions a year | Likely range |
| --------------------------------------------------------------------------- | ----------------: | -----------: |
| A quick clinic in every drugstore                                           |               +13 |   −17 to +33 |
| Nurses and pharmacists take over a quarter of doctors' visits               |               −13 |     −29 to 0 |
| All simple care at what it has to cost                                      |              −216 | −273 to −138 |
| _For comparison: patients shop for scans, lab tests and planned procedures_ |               −76 |  −128 to −25 |

- **Quick clinics alone do not lower the bill.** Doctors' offices and emergency rooms lose $37 billion, but
  the clinics take in $49 billion. That is not all waste. Some people get care they used to go without.
- **The most there is to save is about 4%.** Nine tenths of it comes from tests, scans and small operations,
  and only one tenth from visits. It is a ceiling, not a plan: every simple service is done in the cheapest
  safe place at cost, and nobody uses more of it. How much of care is simple is a judgement.
- **What counts is the price, not the clinic.** Many cheap labs, imaging centers and procedure rooms exist
  already. They lower the bill once insurers pay their price everywhere or patients keep the difference.
  [What could be done](#what-could-be-done) compares these changes.

### What others have found

This has been studied a lot. For simple problems the care is about as good, and the expected savings are
small.

| Study                                                                                                             | Result                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [RAND for Massachusetts](https://www.rand.org/content/dam/rand/pubs/research_briefs/2009/RAND_RB9464-1.pdf), 2009 | Over ten years quick clinics save 0% to 0.9% of health spending. Wider use of nurse practitioners and physician assistants saves 0.6% to 1.3%                                                          |
| [Mehrotra et al.](https://pubmed.ncbi.nlm.nih.gov/19721020/), 2009                                                | Care for a sore throat, an ear infection or a bladder infection costs $110 if it starts at a quick clinic, $166 at a doctor's office and $570 in an emergency room. Quality is similar                 |
| [Weinick et al.](https://www.rand.org/news/press/2010/09/07.html), 2010                                           | Quick clinics and urgent-care centers could handle 14% to 27% of emergency visits. That is worth about $4.4 billion a year                                                                             |
| [Spetz et al.](https://www.healthaffairs.org/doi/10.1377/hlthaff.2013.0544), 2013                                 | Two weeks of care cost $704 elsewhere. After a quick clinic they cost $543 in states with strict rules for nurse practitioners and $484 in states with loose ones                                      |
| [Cochrane review](https://www.cochrane.org/CD001271), 2018                                                        | In 18 trials patients of nurses did as well as patients of primary-care doctors, or slightly better. The effect on cost is unclear                                                                     |
| [Cochrane review](https://www.cochrane.org/CD009009), 2019                                                        | In 17 trials general check-ups did little or nothing to prevent deaths                                                                                                                                 |
| [Chan and Chen](https://www.nber.org/papers/w30608), 2022                                                         | Harder cases differ. In veterans' emergency rooms, patients of nurse practitioners cost 7% more and had 20% more avoidable hospital stays, although the better nurse practitioners outdid many doctors |
| [Sahni et al.](https://www.nber.org/papers/w30857), 2023                                                          | AI, used widely by hospitals, doctors and insurers, could save 5% to 10% within five years                                                                                                             |
| [Akers et al.](https://sciencedaily.com/releases/2024/05/240528115023.htm), 2024                                  | A first visit for a bladder infection costs $30 at a pharmacist, $121 at a doctor's office and $963 in an emergency room. The chain drugstores' foundation paid for part of the study                  |

RAND expected a little more from quick clinics than the model does. Its estimate is older than the finding
that most of their visits are extra. No study turned up in which cheaper simple care lowered the total bill of a
whole region.

## Is it a market that fails?

Does health care cost so much because capitalism fails in it, or because it was never left to work? Some of
both. A market keeps prices down when buyers see the price, can say no and can go to somebody else. Where that
is so, it mostly works in health care too. But little of American health care is bought that way. Repairing the market
as far as studies allow would close about a tenth of the gap with similar countries.

### Who sets the price

Here every dollar is sorted by the deal behind its price. That is not the same as who pays: a patient's
deductible pays a price that the insurer agreed to.

| Who sets the price                                         | Of each $100 in 1999 | In 2023 | What it is                                                                                                        |
| ---------------------------------------------------------- | -------------------: | ------: | ----------------------------------------------------------------------------------------------------------------- |
| Buyers can compare and go elsewhere                        |                  $14 |     $12 | Dentists, glasses, generic drugs, drugstore goods, and home care and nursing homes that people pay for themselves |
| An insurer bargains for it                                 |                  $22 |     $21 | Hospitals and doctors for people with private insurance                                                           |
| Only one company may sell it                               |                   $8 |     $10 | Brand-name drugs, after rebates                                                                                   |
| An insurer bargains, with Medicare's price to fall back on |                   $2 |      $6 | Hospitals and doctors for members of private Medicare plans                                                       |
| A government posts it                                      |                  $29 |     $28 | What Medicare, Medicaid and the military pay                                                                      |
| Running the insurance                                      |                   $5 |      $8 | What insurers and programs spend on themselves, and insurers' profit                                              |
| Everything else                                            |                  $20 |     $15 | Research, buildings, public health, gifts and small programs                                                      |

- **Apart from the last row, spending grew least where buyers can compare:** by 50% per person after inflation,
  against 68% where a government posts the price and 69% where an insurer bargains. This is price and amount
  together.
- **Insurers bargain, but can seldom walk away.** The [next part](#where-buyers-cannot-say-no) says why.
- **Sorting takes judgement.** Dental plans agree on fees with dentists too, for example. Counting them as
  insurers that bargain would bring the $12 down to about $10.

### Where buyers cannot say no

In a shop one person wants a thing, picks it and pays for it. In health care the doctor orders, the patient receives,
the insurer pays, and workers and taxpayers cover it. Two of them could refuse a price: the patient, by going
elsewhere, and the insurer, by leaving a hospital or a drug out. The simulator goes through a year of care for all
175 million people with private insurance and marks the money for which one of them cannot, or has nothing to gain.
The rows overlap.

| What stands in the way                                                                 | Of each $100 | Likely range |
| -------------------------------------------------------------------------------------- | -----------: | -----------: |
| The patient reaches the yearly limit, so a cheaper place saves them nothing in the end |          $49 |   $36 to $63 |
| One owner has over 30% of the local hospital stays, or it is a rural hospital          |          $21 |   $11 to $24 |
| Only one company sells the drug                                                        |          $16 |            – |
| It is an emergency                                                                     |          $10 |    $9 to $12 |
| **At least one of these**                                                              |      **$66** |   $54 to $75 |
| **Neither the patient nor the insurer can say no**                                     |      **$23** |   $13 to $30 |

- **The yearly limit does the most.** By law a plan can ask only so much of a patient in a year. Only about 6 in 100
  people get that far (3 to 11), but half of the money is spent on them. So raising deductibles does not reach the
  expensive care. The row may be nearer to $41, because the model's patients pay
  [a little too much](#how-far-to-trust-this).
- **Few look around before that either.** A study followed 50,409 planned scans of the leg. On the way there, patients
  passed six cheaper places on average. Had they gone to the cheapest, the patient would have saved $84 and the insurer
  $220, so $28 of each $100 is the patient's. Fewer than 1 in 100 looked up a price
  ([Chernew et al.](https://tobin.yale.edu/sites/default/files/2023-02/Physician%20agency%2C%20consumerism%2C%20and%20the%20consumption%20of%20lower-limb%20MRI%20scans.pdf)).
- **The doctor picks the place.** In the same study, which doctor sent the patient goes with 52% of the differences in
  price, and what the patient had to pay with less than 1%.
- **In the model patients keep even less:** $6 of each $100 saved on scans, tests and planned operations, $11 if they
  stay below their yearly limit, and less than $1 for a hospital stay. For single scans that is probably too little,
  because the model spreads the deductible evenly over many bills.
- **How large is too large?** The 30% comes from the rules for mergers. The government presumes that one creating a
  company with more than that hurts competition, if the market also gets clearly more concentrated
  ([Merger Guidelines](https://www.justice.gov/atr/media/1329301/dl?inline)). In nearly half of the metro areas one
  or two hospital systems have all the stays
  ([KFF](https://www.kff.org/health-costs/issue-brief/one-or-two-health-systems-controlled-the-entire-market-for-inpatient-hospital-care-in-nearly-half-of-metropolitan-areas-in-2022/)).
- **It is not a lack of beds.** If one large insurer dropped an owner, other hospitals nearby would have room for its
  members in most places. For only 12% of patients in metro areas they would not. What an insurer cannot do is sell a
  plan without the hospital that people want.
- **The row for drugs is an upper end.** An insurer can leave out a brand-name drug if another treats the same illness.

**What happened when a buyer could say no?** Here is what such a buyer paid where another paid $100:

| Buyer                                                | What gives it the power                                                            | It paid                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The veterans' health system, for 399 drugs in 2017   | It buys as one and can leave a drug out. The law also gives it discounts           | $46 where Medicare's drug plans paid $100 ([GAO](https://www.gao.gov/products/gao-21-111))                                                                                                                                                                                                                                                     |
| Private Medicare plans                               | By law a hospital without a contract gets only Medicare's price                    | $56 for surgery and similar care, $45 for lab tests and emergency visits, $42 for scans, where the same insurer's job plans pay the same hospital $100 ([Healthcare Dive](https://www.healthcaredive.com/news/Trends-in-Price-Ratios-Between-Commercial-Medicare-Advantage-Plans/877785/), on a study in Health Affairs)                       |
| Medicare, for 15 drugs from 2027 on                  | Since a law of 2022 it may bargain                                                 | $56 ([CMS](https://www.cms.gov/newsroom/press-releases/cms-delivers-savings-seniors-15-major-drugs-cancer-chronic-disease)). For the first ten drugs it was $78 ([CMS](https://www.cms.gov/newsroom/fact-sheets/medicare-drug-price-negotiation-program-negotiated-prices-initial-price-applicability-year-2026))                              |
| State workers in Massachusetts                       | They switched to a plan that leaves expensive hospitals out, free for three months | About $60. They paid less for care and also used less of it ([Gruber and McKnight](https://ideas.repec.org/p/nbr/nberwo/20462.html))                                                                                                                                                                                                           |
| Oregon's health plan for teachers and state workers  | Since 2019 it pays hospitals at most twice Medicare's price                        | $75 for outpatient care and $97 for stays. All 24 hospitals stayed ([Milbank](https://www.milbank.org/publications/how-payment-caps-can-reduce-hospital-prices-and-spending-lessons-from-the-oregon-state-employee-plan/))                                                                                                                     |
| _For comparison: insurers, for doctors nobody chose_ | None. An arbitrator decides since 2022                                             | In 2024 $445 where the insurer usually pays $100, if the doctor or hospital won ([Georgetown University](https://chir.georgetown.edu/the-substantial-costs-of-the-no-surprises-act-arbitration-process/)). They won 85% of cases ([CRS](https://www.everycrsreport.com/files/2025-11-26_R48738_df9dc4ba348d33a63502d40ef932faa1db18e335.html)) |

- **Nearly every time a law made the difference.** Only the plan in Massachusetts did without one.
- **Private insurers seldom use the power they have.** Of nearly 15,000 pairs of a hospital and an insurer, 8%
  threatened in public to part between 2021 and 2025, and 2% did
  ([Healthcare Dive](https://www.healthcaredive.com/news/8-of-hospital-insurer-contract-disputes-go-public-study/883579/),
  on a study by Brown University).
- **Employers seldom ask for it.** Of firms with 50 workers or more, 8% offer a plan that leaves many hospitals out.
  Of those with 5,000 or more it is 17%
  ([KFF](https://www.kff.org/health-costs/2025-employer-health-benefits-survey/)).
- **The cases are not all alike.** Some compare two buyers, and others the time before and after. Each buyer differs in
  more than the power to say no. They show the direction better than the size.

### The same thing in 1999 and now

| What something that cost $100 in 1999 costs now, after inflation |  Now | Who sets the price           |
| ---------------------------------------------------------------- | ---: | ---------------------------- |
| A generic drug                                                   |  $62 | Many makers compete          |
| A doctor visit, paid by Medicare                                 | $118 | The government posts it      |
| A doctor visit, paid by a job plan                               | $131 | The insurer bargains         |
| A hospital stay, paid by Medicare                                | $132 | The government posts it      |
| A dental visit                                                   | $140 | Patients can compare         |
| A hospital stay, paid by a job plan                              | $219 | The insurer bargains         |
| A brand-name drug                                                | $477 | One maker, until patents end |

- **Competition works where it is let in.** With one generic maker a drug costs 39% less than the brand did
  before. With two it is 54%, with four 79%, and with six or more over 95%
  ([FDA](https://www.fda.gov/media/133509/download)). For generics Americans pay a third less than people in
  other countries. For brand-name drugs they pay about three times as much, even after rebates
  ([RAND](https://www.rand.org/pubs/research_reports/RRA788-3.html)).
- **It is no guarantee.** Patients can compare dentists, and still a visit to one rose more than a visit to a
  doctor.
- **Two rows are weak.** Brand-name drugs are mostly not the ones of 1999, so that row compares different things.
  And the price of a generic in 1999 is an estimate. A government survey puts it higher
  ([MEPS](https://meps.ahrq.gov/data_files/publications/st144/stat144.shtml)), which would make the fall larger.

### Is it the hunger for profit?

| Kind of hospital | Share of all hospital care | Private price, times Medicare | Spending on the same care, average is 100 | Kept of every $100 |
| ---------------- | -------------------------: | ----------------------------: | ----------------------------------------: | -----------------: |
| Nonprofit        |                        73% |                          2.58 |                                       100 |              $4.40 |
| For-profit       |                        11% |                          2.74 |                                        83 |             $15.60 |
| Public           |                        16% |                          2.29 |                                       112 |              $2.60 |

Prices, spending and what is kept are those of the 2,455 general hospitals with a price from insurance claims.

Profit explains little. Nonprofit and public hospitals give 89% of all hospital care, and private plans pay them
more than twice Medicare's price as well. Beside similar nonprofit hospitals in the same state, for-profit ones
are paid 9% more, give or take 9, and public ones 9% less, give or take 5. Whoever can charge more does,
whatever the legal form. The difference is what becomes of the money: for-profit hospitals keep more of it, and
the others spend more of it.

It is similar elsewhere. Insurers' profit is 0.8% of spending, and all that hospitals and practices keep
explains $232 of the $6,039 gap.

### When sellers agree on prices

Price fixing means that sellers agree instead of competing. One seller alone can do the same where buyers cannot
avoid it. Health care has a long history of both. Some of it is banned, and some of it is how the system works.

| Who                                         | On what                                                           | What came of it                                                                                                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The American Medical Association            | To keep doctors away from a prepaid health plan                   | Banned. The Supreme Court upheld the conviction in 1943 ([ruling](https://www.law.cornell.edu/supremecourt/text/317/519))                                                                                    |
| About 1,750 doctors around Phoenix, Arizona | The most they would charge                                        | Banned. The Supreme Court called it price fixing in 1982 ([ruling](https://www.law.cornell.edu/supremecourt/text/457/332))                                                                                   |
| The Blue Cross and Blue Shield insurers     | Not to compete with each other, their customers said              | Settled for $2.67 billion. They deny it ([settlement](https://www.bcbssettlement.com/))                                                                                                                      |
| Sutter Health, hospitals in California      | Insurers had to take all of its hospitals or none, the state said | Settled for $575 million. Such deals have to stop ([California](https://oag.ca.gov/news/press-releases/attorney-general-bonta-announces-final-approval-575-million-settlement-sutter))                       |
| Teva and Glenmark, makers of generic drugs  | Prices of common drugs                                            | Banned. They admitted it in 2023 and pay $255 million ([CNBC](https://www.cnbc.com/2023/08/21/teva-glenmark-enter-deferred-prosecution-deal-with-doj-over-price-fixing.html))                                |
| The AMA's committee, the RUC                | What each service of a doctor is worth                            | Allowed. The government asks for the advice and decides ([AMA](https://www.ama-assn.org/about/rvs-update-committee-ruc/rvs-update-committee-ruc))                                                            |
| States and their hospitals                  | How much more Medicaid pays, often with a tax on the hospitals    | Allowed, if the federal government agrees ([MACPAC](https://macpac.gov/wp-content/uploads/2024/10/Directed-Payments-in-Medicaid-Managed-Care.pdf)). See [above](#do-states-raise-prices-to-collect-more-tax) |

**Is the committee a cartel?** It comes close. Sellers meet and work out what their services are worth, and
specialists' societies name 22 of its 32 members
([AMA](https://www.ama-assn.org/about/rvs-update-committee-ruc/composition-rvs-update-committee-ruc)). The
services on its list cost $758 billion a year, $15 of each $100 spent on health. But it gives advice, and the
government decides. And it says how fees compare with each other, not how high they are. Without it about
$33 billion would move between doctors, and the total would change by about $3 billion (0 to 18), as shown
[above](#the-committee-that-values-doctors-work).

The government has begun to trust it less. Since January 2026 it takes 2.5% off the value of work that is not
paid by time. It says that few doctors answer the committee's surveys, and that those who do may have an interest
in the result
([CMS](https://www.cms.gov/newsroom/fact-sheets/calendar-year-cy-2026-medicare-physician-fee-schedule-final-rule-cms-1832-f)).
The courts have not stepped in. Six primary-care doctors in Georgia sued over the committee, and in 2012 a judge
dismissed the case, because taking part in Medicare is the doctors' own choice
([American Medical News](https://amednews.com/2012/05/21/gvra0521.htm)).

### Do permits for new hospitals raise prices?

In 26 states and Washington, D.C., nobody may open a general hospital without a permit from the state, a so-called
certificate of need. In 21 states nobody has to ask
([NCSL](https://www.ncsl.org/health/certificate-of-need-state-laws)). In most states with a permit, competitors may
object. Kentucky denied 16% of requests when nobody did, and 57% when somebody did
([review of the research](https://docs.iza.org/dp18457.pdf)). So this looks like a rule that protects hospitals from
competition. Does it raise prices?

|                                                   | Permit needed | No permit |
| ------------------------------------------------- | ------------: | --------: |
| Millions of people                                |           154 |       163 |
| New general hospitals, July 2016 to December 2023 |            12 |        76 |
| The same per 10 million people                    |           0.8 |       4.7 |
| Beds of the middle new hospital                   |            26 |        43 |
| All hospital beds per 1,000 people                |           1.9 |       1.9 |
| **What private plans pay, times Medicare**        |      **2.47** |  **2.58** |
| Owner's share of the local stays                  |           36% |       33% |
| Kept of every $100 that comes in                  |         $3.70 |     $6.70 |

- **Permits do keep new hospitals out.** With the growth in people held constant, 3.7 fewer opened per 10 million
  people, give or take 2.5. Handing out the permits to states by lot gives as large a difference once in 1,000 draws.
  It also holds for larger hospitals alone, and for states that grow slowly.
- **Prices are not higher.** They are 6% lower as they are, and less than 1% lower between similar hospitals in the
  same region, give or take 11. In eleven metro areas that lie on such a border, they are 5% higher on the side with
  the permit, give or take 13. Each of these is well within chance.
- **A difference of up to about a tenth could be missed,** in either direction.
- **Why so little?** One likely reason is that new hospitals are few and small everywhere. Without a permit, 76 opened
  in seven and a half years, where about 1,600 stand. Another is that prices are high
  [even where no owner is large](#why-the-price-is-what-it-is).
- **When Florida dropped its permit** in July 2019, one general hospital had opened there in the three years before.
  Seven opened in the four and a half years after.
- **Others find the same.** A review of the research concludes that permits keep competitors out, and that there is
  little evidence of higher prices ([Courtemanche and Garuccio](https://docs.iza.org/dp18457.pdf)). It warns that
  comparing states, as is done here, cannot prove a cause.

So easier entry is not among the repairs below. It would be fair competition, but nothing here says what it would
save.

### What if the market worked?

| Change                                                       | $ billions a year | Likely range | Part of the gap closed | More hospitals that lose over 5% |
| ------------------------------------------------------------ | ----------------: | -----------: | ---------------------: | -------------------------------: |
| Break up dominant hospital systems                           |               −15 |    −26 to −8 |                     1% |                               40 |
| Insurers spend employers' money as carefully as their own    |               −28 |     −34 to 0 |                     1% |                               64 |
| Patients shop for tests and planned procedures               |               −76 |  −128 to −25 |                     3% |                              109 |
| **Repair the market in every way at once**                   |              −219 |  −481 to +12 |                    10% |                              130 |
| **A perfect market for private patients**                    |              −457 | −532 to −366 |                    21% |                              965 |
| _For comparison: rules on prices, the strong package below_  |              −564 | −646 to −475 |                    25% |                              410 |
| _For comparison: no official list of doctors' fees any more_ |               +81 |  +43 to +150 |                      – |                                0 |

"In every way at once" is a dozen repairs. Large hospital systems are broken up, every price is public, patients
shop, and insurers bargain as hard for employers as for themselves. There are 10% more clinicians, wider roles for
nurses and pharmacists, and quick clinics in drugstores. The committee is gone, billing follows one set of rules,
and malpractice law is reformed. The tax break for insurance is limited, and private Medicare plans get no extra
money. No law sets a price.

- **Why so little?** Repairs work where buyers can choose. They cannot give a town a second hospital, and an
  emergency patient cannot shop. They also leave alone what governments post and what patents protect.
- **The range is wide** because it sets every repair to its weakest, and then to its strongest, at the same time.
  Even at their best the repairs only reach the low end of what the rules would save.
- **Congress's budget office expects less.** By its count, everything that could be done for competition would
  lower private prices by 1% to 3% within ten years, and limits on prices by 3% to over 5%
  ([CBO](https://collections.nlm.nih.gov/txt/nlm:nlmuid-9918487386706676-pdf)). Here all repairs together lower
  private hospital prices by 15% and doctors' fees by 12%.
- **A perfect market is a thought experiment.** Private patients pay hospitals only what their care costs today,
  and doctors only what Medicare pays. Nobody knows how to get there. Many hospitals would lose money, because
  private prices now cover what other patients leave unpaid.
- **Taking the government out is not a repair.** If Medicare dropped its list of doctors' fees and paid the market
  price, spending would rise.

**The market is not the whole story.** The largest piece of the gap is what the government itself pays. Its prices
are far above those of public systems abroad, and that alone is $2,328 of the $6,039, though it is also the
[least certain piece](#where-the-gap-comes-from).

### What other countries do

They limit prices, also where insurers are private.

- **Switzerland:** insurers and hospitals bargain. The canton has to approve the price, and it sets one if they
  cannot agree ([Swiss government](https://www.bag.admin.ch/en/inpatient-tariff-structures)).
- **The Netherlands:** insurers bargain over part of what hospitals charge. An authority sets a maximum for the
  rest ([Health Systems
  Monitor](https://eurohealthobservatory.who.int/monitors/health-systems-monitor/countries-hspm/hspm/netherlands-2016/financing/payment-mechanisms),
  as of 2016).
- **Japan, Germany and France:** many insurers, but one national framework for fees
  ([AJMC](https://ajmc.com/view/how-japan-germany-and-france-control-spending-in-a-fee-for-service-system)).

So the line does not run between market and government. What counts is whether somebody can refuse a price. That is
also what works best in the model, where a price to fall back on [does most of the work](#what-could-be-done).

### Is it a spiral?

- **The long rise is real, and not only American.** Health care took 5.0% of the economy in 1960 and 17.4% in 2013.
  In the other member countries of the OECD the average went from 3.7% to 8.7%
  ([CMS](https://www.cms.gov/Research-Statistics-Data-and-Systems/Statistics-Trends-and-Reports/NationalHealthExpendData/Downloads/HistoricalNHEPaper.pdf)).
- **After 2013 it slowed.** Eleven years later, in 2024, the share was 18.1%. In 2025 it jumped to 18.5%
  ([Peterson-KFF](https://www.healthsystemtracker.org/chart-collection/u-s-spending-healthcare-changed-time/)).
  This time it is more about use than price: prices rose 2.6% that year, and the use of care 4.5%.
- **A spiral needs a loop.** Prices push up costs, and costs push up prices. Hospitals' reports show the first half,
  [in part](#what-comes-first-the-price-or-the-cost). They do not show the second, at least not for one
  hospital compared with its neighbors.

### What this cannot show

- **It compares rules and does not prove a cause.** What each repair does comes from studies of small changes in a
  few places. Nobody has seen all of them at once.
- **Two repairs are missing.** Easier entry for new hospitals [does not show in
  prices](#do-permits-for-new-hospitals-raise-prices), and for patents that end sooner no usable numbers turned
  up.
- **Medicare's prices might follow.** If private prices fell and hospitals spent less, Medicare might pay less too.
  That is not counted.

## What could be done

Change in national spending once prices and costs have settled, which takes years. The total today is
$4,925 billion. Nothing here is ranked by whether it is a good idea. "More hospitals" counts those
that would start to lose over 5% a year.

| Change                                                        | $ billions a year | Likely range | Worth knowing                                                                                                      |
| ------------------------------------------------------------- | ----------------: | -----------: | ------------------------------------------------------------------------------------------------------------------ |
| **Prices of care**                                            |                   |              |                                                                                                                    |
| Cap private hospital prices at 1.5 × Medicare                 |              −209 | −257 to −111 | 547 more hospitals (145 to 810)                                                                                    |
| Cap private hospital prices at 2 × Medicare                   |              −109 |  −156 to −37 | 217 more hospitals (46 to 328)                                                                                     |
| Cap only out-of-network prices, at 2 × Medicare               |               −98 |  −141 to −34 | 184 more hospitals (39 to 285), which stay free to negotiate                                                       |
| Patients shop for tests and planned procedures                |               −76 |  −128 to −25 | 109 more hospitals (16 to 147). Effect size from employers that tried it                                           |
| Same price in a hospital clinic or an office                  |               −68 |   −81 to −54 | 223 more hospitals (39 to 341)                                                                                     |
| Insurers spend employers' money as carefully as their own     |               −28 |     −34 to 0 | 64 more hospitals (10 to 107). Rests on one study from Massachusetts                                               |
| Break up dominant hospital systems                            |               −15 |    −26 to −8 | 40 more hospitals (9 to 69). Mergers it would prevent later are not counted                                        |
| Publish every price                                           |                −3 |      −6 to 0 | Effect size from CBO                                                                                               |
| Every payer pays hospitals the same rate                      |                +5 |     −1 to +8 | About $220 billion moves from premiums to taxes. 397 fewer hospitals (106 to 487)                                  |
| **Doctors' fees**                                             |                   |              |                                                                                                                    |
| Cap private doctor fees at 1.25 × Medicare                    |               −67 |  −146 to −30 | The model knows doctor prices less well                                                                            |
| 10% more clinicians                                           |               −29 |     −58 to 0 | The effect on fees is a guess                                                                                      |
| Cut fees that are too high and keep the savings               |               −27 |   −68 to −14 | Assumes 10% too much for procedures, scans and tests                                                               |
| Measure the work, without the AMA committee                   |                +3 |     0 to +18 | Assumes visits are underpaid by 10%. About $33 billion moves between services                                      |
| No official fees, Medicare pays the market price              |               +81 |  +43 to +150 | Taxes rise by $62 billion                                                                                          |
| **Simple care**                                               |                   |              |                                                                                                                    |
| All simple care at what it has to cost                        |              −216 | −273 to −138 | A ceiling, not a policy. 395 more hospitals (83 to 606)                                                            |
| Nurses and pharmacists take over a quarter of doctors' visits |               −13 |     −29 to 0 | They are paid 85% of a doctor's fee                                                                                |
| A quick clinic in every drugstore                             |               +13 |   −17 to +33 | 58% of the visits are extra                                                                                        |
| **Drugs**                                                     |                   |              |                                                                                                                    |
| Brand prices at the level of other countries                  |              −216 | −233 to −192 | Any effect on new drugs is not counted                                                                             |
| Brand prices halfway there                                    |              −108 |  −117 to −96 | The same                                                                                                           |
| Medicare negotiates all brand drugs                           |               −54 |   −57 to −52 | Private plans keep paying today's prices                                                                           |
| **Paperwork**                                                 |                   |              |                                                                                                                    |
| One set of billing rules                                      |               −20 |     −64 to 0 | 71 fewer hospitals (5 to 113). About $81 billion of work would go, but payers see only part of it                  |
| End extra payments to Medicare Advantage                      |               −21 |    −33 to −6 | Taxes fall by $86 billion, premiums of these members rise by $64 billion                                           |
| **Amount of care**                                            |                   |              |                                                                                                                    |
| A fifth less obesity, diabetes and heart disease              |              −146 |  −216 to −78 | A goal, not a policy. The cost of getting there is not counted                                                     |
| Stop a quarter of low-value care                              |               −34 |   −36 to −33 | Published work thinks $13 to $29 billion is achievable                                                             |
| Raise employer deductibles by half                            |               −29 |   −36 to −20 | Patients pay $9 billion more at the counter and skip useful care too                                               |
| Limit the tax break on employer insurance                     |               −21 |    −34 to −8 | Works through higher deductibles. The extra tax revenue is not counted                                             |
| Malpractice reform                                            |               −18 |    −30 to −8 | Effect size from memory of a CBO analysis                                                                          |
| **Coverage**                                                  |                   |              |                                                                                                                    |
| Cover everyone who is uninsured                               |               +98 |  +88 to +116 | 25 million people see doctors about two thirds more often                                                          |
| Medicaid pays Medicare rates                                  |               +47 |   +46 to +49 | More doctors may then accept Medicaid, which is not counted                                                        |
| **Making the market work**                                    |                   |              |                                                                                                                    |
| A perfect market for private patients                         |              −457 | −532 to −366 | A thought experiment. 965 more hospitals (318 to 1,300)                                                            |
| Repair the market in every way at once                        |              −219 |  −481 to +12 | 130 more hospitals (39 to 191). [What it includes](#what-if-the-market-worked)                                     |
| **Combinations**                                              |                   |              |                                                                                                                    |
| One public plan for everyone                                  |              −315 | −456 to −193 | 5% more care and 29 more hospitals (29 to 94). Taxes rise by $1,207 billion, other payments fall by $1,522 billion |
| Moderate package                                              |              −321 | −363 to −269 | 293 more hospitals (71 to 441)                                                                                     |
| Strong package                                                |              −564 | −646 to −475 | 410 more hospitals (118 to 629)                                                                                    |

The moderate package combines the 2 × cap, the same price in clinics and offices, one set of billing
rules, drug prices halfway, no extra Medicare Advantage payments and less low-value care. The strong
package tightens the hospital cap, caps doctor fees at 1.1 × Medicare, sets brand prices at the level
of other countries and covers the uninsured.

Six patterns stand out.

1. **Changing the fallback does most of the work.** A cap that applies only when a hospital refuses a
   contract gets about 90% of the savings of a direct cap, because negotiated prices move toward it.
   This assumes private prices follow the fallback nearly as closely as Medicare Advantage prices
   do.
2. **Making patients pay more does little.** The costliest 5% of people account for half of all
   spending, and they reach their yearly limit early. Letting patients shop does more, because it
   lowers the price and not the use, but it only reaches care that can be planned.
3. **Some changes move money more than they save it.** Equal rates for every payer and lower Medicare
   Advantage payments mostly change who pays.
4. **Every dollar saved is somebody's income.** Under the strong package drug makers lose about two thirds
   of their income from US pharmacies, doctors lose 13% and office staff 26%.
5. **Lower costs alone do not lower prices.** Simpler billing would save hospitals and doctors about $81
   billion a year. But prices do not follow a hospital's own costs, so the model lets a quarter of that reach
   payers. The rest stays with hospitals and practices, and fewer hospitals lose money. This number is
   uncertain. If savings came to all hospitals at once, employers and insurers might get most of them.
   Together with a cap on prices simpler billing helps in another way: it softens the blow for hospitals.
6. **Rules on prices do more than repairs to the market.** Even a perfect market for private patients saves less
   than the strong package, as shown [above](#what-if-the-market-worked).

Even the strong package leaves spending near $11,900 per person. That is well above similar countries
and above the $9,201 expected for a country this rich.

## How far to trust this

The $4.9 trillion total is not evidence. Every line is scaled to the national accounts, so it matches
by construction. The evidence is what the model gets right before that.

- **Before any scaling,** the simulated bills reach 90% of what private insurers really paid, 92% for
  Medicare and 83% for Medicaid.
- **28 checks nothing was tuned to:** 11 match within 5%, 12 come within 20%, 5 miss.
- **1999 as a second test.** Of 12 checks nothing was tuned to, 4 match, 5 are close and 3 miss. Before
  any scaling the simulated bills reach 100% of what private insurers paid, 98% for Medicare and 77% for
  Medicaid.
- **Two famous trials repeated in the model.** This is weaker evidence, because each trial also helped
  to set an input. The RAND experiment matches, as it should. Of four results from Oregon's Medicaid
  lottery, 1 matches, 1 is close and 2 miss.
- **Nine levers against published estimates.** Only five are fair tests. One public plan and breaking up
  hospital systems fall inside the published range, which is wide for the first. The 2 × cap saves more than
  published work expects. Quick clinics and wider roles for nurses save less. The other four share a source with an
  input: two fall inside the range and two save more. Read the savings from lower prices as leaning high.

The misses matter, so here they are.

- **Doctor bills.** Claims-based prices and visits give only 70% of what private insurers paid
  doctors. This is the largest hole in the model.
- **Private price against hospital cost.** The model says private plans pay 199% of cost, and the hospital
  association's survey says 145%. The sources disagree with each other. Claims data put private prices at
  2.2 to 2.5 times Medicare and the survey implies about 1.7. CBO notes that unpaid bills pull the lower
  figure down ([CBO](https://www.cbo.gov/publication/57422)). The yearly reports allow anything from 1.8
  to 2.6, as [shown above](#what-real-hospitals-are-paid). If the survey is right, private hospital prices
  stand out only a little over half as much, and limits on them save the low end of their ranges: about
  $37 billion with the 2 × cap and $111 billion with the 1.5 × cap.
- **Hospitals under pressure.** MedPAC finds that hospitals which earn little from other patients hold their
  costs down and lose about 10 points less on Medicare patients. The reports for 2023 show the same, more
  weakly. In the model a low surplus simply means high costs, which gets the sign wrong.
- **Unpaid hospital care.** $17 billion in the model, $22 to $35 billion in published counts.
- **What patients pay themselves.** In the model 32% of the members of job plans pay $1,000 or more a year, and
  claims say 26%
  ([KFF](https://www.healthsystemtracker.org/chart-collection/how-much-do-people-with-employer-plans-spend-out-of-pocket-on-cost-sharing/)).
  With smaller payments that fit the claims, $41 of each $100 instead of $49 would go to people at their
  yearly limit, and $61 instead of $66 to at least one of the [reasons above](#where-buyers-cannot-say-no). Both lie
  inside the ranges given there.
- **Oregon.** The model expects smaller growth in hospital stays and larger growth in spending than
  the trial found.

The three misses for 1999: Medicaid's bills, because part of what it paid hospitals was lump sums that
belong to no patient; too many uninsured people between 45 and 64, because the model gives early retirees
no plan from their old employer; and 28 emergency visits per 100 people where 38 were counted.

**A number we could not reproduce.** RAND reports that an owner's share of local beds explains 18% of the
differences in hospital prices. With the prices in RAND's own annex it comes to 2%, and no way of counting
we tried gave more than about 3%. Its comparison lets every metro area have a price level of its own,
which may be the reason. An earlier version of the model was checked against the 18% and missed it. That
check is gone, because the model now starts from the real prices. RAND's other figure, prices about 3.5%
higher for 10 points more of the local beds, is the upper end of the range used here for breaking up
hospital systems.

Five mistakes were found late, and they say something about where models go wrong: the national totals
looked fine each time. Drawing the town picked out a resident with 792 specialist visits in one year.
Going through every lever for every group of people showed the uninsured cutting their emergency visits by
62% once covered, against the trial evidence. It also showed members of private Medicare plans paying for
supplements they do not have. The real owners showed that guessing them from names had missed 60% of
the hospital pairs that belong together. And following hospitals over the years showed that savings on
paperwork cannot simply become lower prices, as an earlier version took for granted. All five are fixed, and
four of them have tests of their own.

**What is real and what is filled in.** The hospitals, their size, patients, income and spending are real.
So are the owners of 4,021 hospitals and the private prices of 2,872, both from RAND. A price that rests
on few patients is moved toward what similar hospitals in the state get. Two things are filled in: what
private plans pay the other hospitals, and how strong each insurer is in each place. They are filled in so
that states and the country come out right. They say nothing about any single hospital, and the page never
shows them next to a real name.

RAND does not allow posting its numbers for single hospitals, from this or its earlier rounds. They stay on the
computer that runs the simulator, and only groups of hospitals appear here and in the saved results. Without
RAND's file the model guesses owners from names and works out prices from the state's average and the hospital's
own report. That moves no answer in the table above by more than about $3 billion.

**What this leaves out:** health outcomes, waiting, quality, fairness, new treatments, the years of
transition and politics. The ranges show how far an answer moves when one uncertain number changes.
They do not cover everything that could be wrong.

## What to do next

In order of how much each would teach us:

1. **Follow whole states over time.** Comparing neighbors cannot show what happens when all hospitals of a state get
   more money at once. The years are now known in which six states raised Medicaid's pay, often with a tax on
   hospitals. What did hospitals charge private plans afterward, and what became of employer premiums there?
2. **Read the price lists that hospitals must post.** The law requires them to publish what each insurer
   pays ([the rule](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-E/part-180)). That would
   replace the last large guess about local markets, how strong each insurer is in each place.
3. **Show the real owners.** The government keeps a public list of hospital systems
   ([AHRQ](https://www.ahrq.gov/chsp/data-resources/compendium-2023.html)). Unlike RAND's it could be
   shown on the page, so that readers see who owns their hospital.
4. **Replace synthetic spending with survey records** (MEPS household files) to test how care spreads over
   real people.
5. **Fill in the years between 1999 and 2023,** with the hospitals and insurance networks of each year. If
   the bargaining story is right, private hospital prices should pull away when insurers lose the option
   to say no.
6. **Measure how much care is simple,** from claims by procedure. The 4% that simple care could save rests
   on judgement about this.
7. **Follow prices where a permit ended.** Florida dropped its permit in 2019. The next round of claims could show
   whether prices near the new hospitals fell.
8. **Look up the numbers entered from memory,** listed in [MODEL.md](docs/MODEL.md#limits).
