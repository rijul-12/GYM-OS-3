'use client'
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Opens the browser's print dialog; "Save as PDF" there gives a PDF copy. */
export function PrintButton() {
  return (
    <Button onClick={() => window.print()} className="h-10 bg-brand-gradient text-white border-0 glow-brand" data-testid="print-receipt">
      <Printer className="h-4 w-4 mr-2" />Print or save PDF
    </Button>
  )
}
