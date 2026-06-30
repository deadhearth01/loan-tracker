export interface LoanCalculation {
  principal: number
  interestRate: number
  durationMonths: number
  interestAmount: number
  totalAmount: number
  monthlyEmi: number
}

export function calculateSimpleInterest(
  principal: number,
  interestRate: number = 20,
  durationMonths: number
): LoanCalculation {
  const interestAmount = principal * (interestRate / 100)
  const totalAmount = principal + interestAmount
  const monthlyEmi = Math.round((totalAmount / durationMonths) * 100) / 100

  return {
    principal,
    interestRate,
    durationMonths,
    interestAmount,
    totalAmount,
    monthlyEmi,
  }
}

export function calculateRecoveryRate(collected: number, total: number): number {
  if (total === 0) return 0
  return Math.round((collected / total) * 10000) / 100
}

export function calculateOutstanding(total: number, paid: number): number {
  return Math.max(total - paid, 0)
}

export interface EmiScheduleItem {
  installmentNumber: number
  dueDate: Date
  emiAmount: number
}

export function generateEmiSchedule(
  startDate: Date,
  durationMonths: number,
  monthlyEmi: number
): EmiScheduleItem[] {
  const schedule: EmiScheduleItem[] = []
  for (let i = 1; i <= durationMonths; i++) {
    const dueDate = new Date(startDate)
    dueDate.setMonth(dueDate.getMonth() + i)
    schedule.push({
      installmentNumber: i,
      dueDate,
      emiAmount: monthlyEmi,
    })
  }
  return schedule
}
