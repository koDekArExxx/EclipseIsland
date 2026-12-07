# EclipseIsland 1.2.2

В Windows отключены DirectComposition video overlays для обхода возможных графических артефактов. Аппаратное декодирование не отключалось. В плеере убрана скруглённая маска поверхности, добавлен масштаб «авто / заполнить / весь кадр». Авто убирает поля с обрезкой до 10% одного измерения, при более существенном несовпадении пропорций сохраняет весь кадр. Масштаб не меняет запись или экспорт. Редактор 1.2.1 сохранён.

PowerShell в VS Code, в папке проекта:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd start
```

Сборка локального установщика:

```powershell
npm.cmd run dist:win
```

Публикация после проверки на Windows (исходники загружаются скриптом, затем workflow создаёт релиз; не запускайте выпуск дважды):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Upload-1.2.2.ps1
gh workflow run release.yml --repo koDekArExxx/EclipseIsland --ref main -f version=1.2.2 -f notes="Исправление видеоплеера"
```

Перед публикацией убедитесь, что в main нет более новых изменений. Если GitHub CLI не авторизован, выполните `gh auth login`.
