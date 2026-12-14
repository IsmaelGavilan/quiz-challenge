# Crea el primer administrador. La contraseña no se escribe en el historial de la terminal.
param(
  [switch]$Probe
)

$ErrorActionPreference = 'Stop'
$OutputEncoding = [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Quiz Challenge - primer administrador'
$form.Width = 440
$form.Height = 280
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.Topmost = $true

function Add-Label([string]$text, [int]$top) {
  $label = New-Object System.Windows.Forms.Label
  $label.Text = $text
  $label.Left = 16
  $label.Top = $top
  $label.Width = 390
  $form.Controls.Add($label)
}

function Add-Box([int]$top, [bool]$secret) {
  $box = New-Object System.Windows.Forms.TextBox
  $box.Left = 16
  $box.Top = $top
  $box.Width = 390
  if ($secret) { $box.UseSystemPasswordChar = $true }
  $form.Controls.Add($box)
  return $box
}

$enye = [char]0x00F1
Add-Label 'Usuario' 12
$user = Add-Box 32 $false
if ($env:QUIZ_ADMIN_USER) { $user.Text = $env:QUIZ_ADMIN_USER }
Add-Label ("Contrase" + $enye + "a (minimo 12 caracteres)") 64
$pass = Add-Box 84 $true
Add-Label ("Repite la contrase" + $enye + "a") 116
$again = Add-Box 136 $true

$ok = New-Object System.Windows.Forms.Button
$ok.Text = 'Crear'
$ok.Left = 230
$ok.Top = 180
$ok.DialogResult = [System.Windows.Forms.DialogResult]::OK
$cancel = New-Object System.Windows.Forms.Button
$cancel.Text = 'Cancelar'
$cancel.Left = 316
$cancel.Top = 180
$cancel.DialogResult = [System.Windows.Forms.DialogResult]::Cancel
$form.Controls.Add($ok)
$form.Controls.Add($cancel)
$form.AcceptButton = $ok
$form.CancelButton = $cancel

if ($Probe) {
  $form.Add_Shown({ $form.Close() })
  [void]$form.ShowDialog()
  $form.Dispose()
  exit 0
}

$answer = $form.ShowDialog()
$form.Dispose()
if ($answer -ne [System.Windows.Forms.DialogResult]::OK) { exit 2 }

function Emit([string]$value) {
  Write-Output ([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($value)))
}
Emit $user.Text.Trim()
Emit $pass.Text
Emit $again.Text
