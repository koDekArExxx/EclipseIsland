$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$Client=$null;$Response=$null;$Stream=$null;$Buffer=$null
try {
 $Line=[Console]::ReadLine()
 if(!$Line -or $Line.Length -gt 16384){throw 'InvalidRequest'}
 $InputData=$Line | ConvertFrom-Json
 $Uri=[Uri]$InputData.url
 if($Uri.Scheme -ne 'https' -or $Uri.UserInfo -or $Uri.AbsoluteUri.Length -gt 4096){throw 'HTTPSRequired'}
 Add-Type -AssemblyName System.Net.Http
 [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
 $Handler=New-Object Net.Http.HttpClientHandler
 $Handler.AllowAutoRedirect=$false
 $Handler.UseProxy=$true
 $Handler.Proxy=[Net.WebRequest]::GetSystemWebProxy()
 $Client=[Net.Http.HttpClient]::new($Handler)
 $Client.Timeout=[TimeSpan]::FromSeconds(8)
 foreach($Key in @('User-Agent','Accept')){if($InputData.headers.$Key){[void]$Client.DefaultRequestHeaders.TryAddWithoutValidation($Key,[string]$InputData.headers.$Key)}}
 $Response=$Client.GetAsync($Uri,[Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
 $Stream=$Response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
 $Buffer=New-Object IO.MemoryStream
 $Chunk=New-Object byte[] 16384
 while(($Count=$Stream.Read($Chunk,0,$Chunk.Length)) -gt 0){if(($Buffer.Length+$Count) -gt 8388608){throw 'ResponseTooLarge'};$Buffer.Write($Chunk,0,$Count)}
 $Headers=@{}
 foreach($Entry in $Response.Headers){if($Entry.Key -in @('Retry-After','Expires')){$Headers[$Entry.Key]=($Entry.Value -join ', ')}}
 foreach($Entry in $Response.Content.Headers){if($Entry.Key -in @('Content-Type','Content-Length','Expires')){$Headers[$Entry.Key]=($Entry.Value -join ', ')}}
 @{ok=$true;status=[int]$Response.StatusCode;headers=$Headers;body=[Convert]::ToBase64String($Buffer.ToArray())} | ConvertTo-Json -Compress -Depth 4 | ForEach-Object {[Console]::WriteLine($_)}
} catch {
 $RootError=$_.Exception
 while($RootError.InnerException){$RootError=$RootError.InnerException}
 @{ok=$false;error=$RootError.GetType().FullName} | ConvertTo-Json -Compress | ForEach-Object {[Console]::WriteLine($_)}
} finally {if($Stream){$Stream.Dispose()};if($Buffer){$Buffer.Dispose()};if($Response){$Response.Dispose()};if($Client){$Client.Dispose()}}
