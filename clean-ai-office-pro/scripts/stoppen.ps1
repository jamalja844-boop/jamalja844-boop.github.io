# Stopt alleen de processen van dit programma. Zoekt op poort, want venstertitels zijn in Windows Terminal niet vindbaar.
param([int[]]$Poorten)
foreach ($c in (Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $Poorten -contains $_.LocalPort })) {
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)" -ErrorAction SilentlyContinue
  if ($p -and $p.CommandLine -match 'uvicorn app\.main:app|next[\\/]dist') { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
}
Start-Sleep -Seconds 1   # Windows geeft de bestanden kort na het stoppen pas vrij
