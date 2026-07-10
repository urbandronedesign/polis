"""Monthly cashflow → frais financiers, plus pure-Python NPV / IRR.

Timing convention (documented, so the bilan reproduces to the euro):
  * Outflows (land + construction draws) hit at the **start** of their month.
  * Receipts (revenue) land at the **end** of their month → they reduce the
    following month's outstanding balance.
  * Interest for month t is charged on the debt-funded outstanding balance
    *during* month t (simple, non-capitalised), scaled by `debt_ratio`.

    frais_financiers = Σ_t  max(0, cumOut≤t − cumIn<t) × (rate/12) × debt_ratio

Bullet phasing (all cost at month 1, all revenue at month T) gives the clean
closed form used by the golden test:  frais = base × (rate/12) × T.
"""

from __future__ import annotations

from .models import Finance, FinanceResult, Line


def _expand_curve(curve, total: float, n_months: int, bullet_at_end: bool) -> list:
    """Turn a weight curve into a per-month amount array of length n_months."""
    arr = [0.0] * n_months
    if not total:
        return arr
    if curve:
        if abs(sum(curve) - 1.0) > 1e-6:
            raise ValueError("curve weights must sum to 1.0")
        if len(curve) > n_months:
            raise ValueError("curve longer than duration_months")
        for i, w in enumerate(curve):
            arr[i] += w * total
    else:
        arr[n_months - 1 if bullet_at_end else 0] += total
    return arr


def compute_promoteur_finance(
    cost_total: float,
    land_price: float,
    revenue: float,
    finance: Finance,
) -> FinanceResult:
    """Frais financiers over the operation, given costs, land and revenue."""
    T = finance.duration_months
    monthly_rate = finance.interest_rate / 12.0

    out = _expand_curve(finance.construction_curve, cost_total, T, bullet_at_end=False)
    out[0] += land_price                      # land paid at month 1
    inflow = _expand_curve(finance.revenue_curve, revenue, T, bullet_at_end=True)

    cum_out = 0.0
    cum_in_prev = 0.0
    frais = 0.0
    peak = 0.0
    balances: list[float] = []
    for t in range(T):
        cum_out += out[t]
        outstanding = cum_out - cum_in_prev
        debt = max(0.0, outstanding)
        frais += debt * monthly_rate * finance.debt_ratio
        peak = max(peak, debt)
        balances.append(round(outstanding, 2))
        cum_in_prev += inflow[t]

    lines = [
        Line("frais financiers", frais,
             f"Σ monthly interest, rate {finance.interest_rate}/12, "
             f"debt_ratio {finance.debt_ratio}, {T} months"),
        Line("peak debt", peak, "max outstanding balance"),
    ]
    return FinanceResult(
        frais_financiers=round(frais, 2),
        peak_debt=round(peak, 2),
        monthly_balance=balances,
        lines=lines,
    )


# --------------------------------------------------------------------------- #
# Pure-Python NPV / IRR (replaces numpy-financial to stay dependency-free)
# --------------------------------------------------------------------------- #

def npv(rate: float, cashflows: list) -> float:
    """Net present value; cashflows[0] at t=0."""
    return sum(cf / (1.0 + rate) ** t for t, cf in enumerate(cashflows))


def irr(cashflows: list, lo: float = -0.9999, hi: float = 10.0,
        tol: float = 1e-9, max_iter: int = 200):
    """Internal rate of return via bisection. Returns None if no sign change."""
    if not cashflows or all(cf >= 0 for cf in cashflows) or all(cf <= 0 for cf in cashflows):
        return None
    f_lo = npv(lo, cashflows)
    f_hi = npv(hi, cashflows)
    if f_lo * f_hi > 0:
        # No bracketed root in [lo, hi]; scan for a sign change.
        prev_r, prev_f = lo, f_lo
        step = 0.01
        r = lo + step
        bracketed = False
        while r <= hi:
            f = npv(r, cashflows)
            if prev_f * f <= 0:
                lo, hi, f_lo = prev_r, r, prev_f
                bracketed = True
                break
            prev_r, prev_f = r, f
            r += step
        if not bracketed:
            return None
    for _ in range(max_iter):
        mid = 0.5 * (lo + hi)
        f_mid = npv(mid, cashflows)
        if abs(f_mid) < tol:
            return mid
        if f_lo * f_mid < 0:
            hi = mid
        else:
            lo, f_lo = mid, f_mid
    return 0.5 * (lo + hi)
