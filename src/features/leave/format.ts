export const leaveUnits = (value: number) => new Intl.NumberFormat('en-NP', { maximumFractionDigits: 4 }).format(value)
export const leaveLabel = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2')
