const currencyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatMoney(value: string | number): string {
  const num = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(num)) {
    return currencyFormatter.format(0)
  }
  return currencyFormatter.format(num)
}

export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('T')[0].split('-').map(Number)
  if (!year || !month || !day) {
    return isoDate
  }
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(year, month - 1, day))
}
