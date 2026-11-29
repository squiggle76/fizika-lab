// Navigation adapter only; the original lesson content, algorithms and keys stay intact.
window.openLegacyMaterial=function(entry){
 if(entry.legacy.kind==='euler'){document.getElementById('subject-geometry').click();return}
 document.getElementById('subject-physics').click();
 if(entry.legacy.kind==='diagnostic'){view('diagnostic');startDiag(entry.legacy.id);return}
 state.lesson=entry.legacy.id;state.sub='read';view('lessons');renderLessonList();renderLesson();
};
