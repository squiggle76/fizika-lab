// Navigation adapter only; the original lesson content, algorithms and keys stay intact.
window.openLegacyMaterial=function(entry){
 let note=document.getElementById('legacy-restart-info');
 if(!note){note=document.createElement('section');note.id='legacy-restart-info';note.className='panel';document.getElementById('legacy-app').prepend(note)}
 note.innerHTML='<button class="secondary" disabled>Почати урок заново</button><p class="m303-muted">Цей старий модуль зберігає результати лише в браузері, без профілів A/S/V. Викладацький новий цикл зі збереженням серверної історії поки недоступний.</p>';
 if(entry.legacy.kind==='euler'){document.getElementById('subject-geometry').click();return}
 document.getElementById('subject-physics').click();
 if(entry.legacy.kind==='diagnostic'){view('diagnostic');startDiag(entry.legacy.id);return}
 state.lesson=entry.legacy.id;state.sub='read';view('lessons');renderLessonList();renderLesson();
};
